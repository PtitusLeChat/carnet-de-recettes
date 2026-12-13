package fr.carnetrecettes.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Ce que la page web ne sait pas faire seule sur Android. */
@CapacitorPlugin(name = "Carnet")
public class CarnetPlugin extends Plugin {

    private static String partage;

    static boolean recevoir(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return false;
        CharSequence texte = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (texte == null) return false;
        partage = texte.toString();
        return true;
    }

    @PluginMethod
    public void getShared(PluginCall call) {
        JSObject r = new JSObject();
        r.put("text", partage);
        partage = null;
        call.resolve(r);
    }

    @PluginMethod
    public void ocr(PluginCall call) {
        try {
            byte[] octets = Base64.decode(call.getString("image", ""), Base64.DEFAULT);
            Bitmap image = BitmapFactory.decodeByteArray(octets, 0, octets.length);
            TextRecognizer lecteur = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            lecteur.process(InputImage.fromBitmap(image, 0))
                    .addOnSuccessListener(texte -> {
                        StringBuilder s = new StringBuilder();
                        texte.getTextBlocks().forEach(bloc -> bloc.getLines().forEach(l -> s.append(l.getText()).append('\n')));
                        JSObject r = new JSObject();
                        r.put("text", s.toString());
                        call.resolve(r);
                    })
                    .addOnFailureListener(e -> call.reject(e.getMessage()))
                    .addOnCompleteListener(t -> lecteur.close());
        } catch (Exception e) {
            call.reject("image illisible");
        }
    }

    @PluginMethod
    public void fetch(PluginCall call) {
        String adresse = call.getString("url", "");
        boolean binaire = Boolean.TRUE.equals(call.getBoolean("binary", false));
        new Thread(() -> {
            try {
                URL url = new URL(adresse);
                HttpURLConnection c = null;
                for (int saut = 0; saut < 6; saut++) {
                    if (!url.getProtocol().equals("https") && !url.getProtocol().equals("http")) throw new Exception("adresse non prise en charge");
                    if (url.getProtocol().equals("http")) url = new URL("https" + url.toString().substring(4));
                    c = (HttpURLConnection) url.openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(20000);
                    c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36");
                    c.setRequestProperty("Accept-Language", "fr-FR,fr;q=0.9");
                    int code = c.getResponseCode();
                    if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                        url = new URL(url, c.getHeaderField("Location"));
                        continue;
                    }
                    if (code != 200) throw new Exception("réponse " + code);
                    break;
                }
                ByteArrayOutputStream tampon = new ByteArrayOutputStream();
                try (InputStream in = c.getInputStream()) {
                    byte[] morceau = new byte[16384];
                    int n;
                    while ((n = in.read(morceau)) > 0) {
                        tampon.write(morceau, 0, n);
                        if (tampon.size() > 8_000_000) throw new Exception("page trop lourde");
                    }
                }
                JSObject r = new JSObject();
                r.put("url", url.toString());
                if (binaire) {
                    r.put("base64", Base64.encodeToString(tampon.toByteArray(), Base64.NO_WRAP));
                } else {
                    Charset jeu = StandardCharsets.UTF_8;
                    Matcher m = Pattern.compile("charset=([\\w-]+)", Pattern.CASE_INSENSITIVE).matcher(String.valueOf(c.getContentType()));
                    if (m.find() && Charset.isSupported(m.group(1))) jeu = Charset.forName(m.group(1));
                    r.put("body", new String(tampon.toByteArray(), jeu));
                }
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "erreur réseau" : e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void print(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            PrintManager impression = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            impression.print("Recette", getBridge().getWebView().createPrintDocumentAdapter("Recette"), new PrintAttributes.Builder().build());
            call.resolve();
        });
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/json");
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "mes-recettes.json"));
        startActivityForResult(call, i, "fichierChoisi");
    }

    @ActivityCallback
    private void fichierChoisi(PluginCall call, ActivityResult resultat) {
        if (call == null) return;
        Uri uri = resultat.getData() == null ? null : resultat.getData().getData();
        if (resultat.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.reject("annulé");
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            call.resolve();
        } catch (Exception e) {
            call.reject("écriture impossible");
        }
    }
}
