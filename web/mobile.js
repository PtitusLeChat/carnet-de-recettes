"use strict";
// Ajouts de la version Android : appareil photo, lecture du texte, partage, impression, sauvegarde.
const natif = (m, o) => window.Capacitor.nativePromise('Carnet', m, o || {});

const retour = el('button', { id: 'retour', textContent: '← Liste', onclick: () => document.body.classList.remove('open') });
const plus = el('button', { textContent: '⋮', ariaLabel: 'Menu', onclick: () => menu() });
$('header').prepend(retour);
$('header h1').textContent = 'Mon carnet';
$('header h1').after(plus);
const chips = el('div', { id: 'chips' });
$('#q').after(chips);
document.body.append(el('button', { id: 'fab', className: 'p', textContent: '+ Nouvelle recette', onclick: () => ajouter() }));

function puces() {
  chips.replaceChildren(...[...$('#f').options].map(o => el('button', {
    textContent: o.value ? o.textContent : 'Toutes (' + S.recipes.length + ')',
    className: o.value === $('#f').value ? 'p' : '',
    onclick: () => { $('#f').value = o.value; document.body.classList.remove('open'); draw(); puces(); }
  })));
}
const foldersPC = folders;
folders = () => { foldersPC(); puces(); };

function ecran(titre, ...contenu) {
  status('');
  document.body.classList.add('open');
  $('#view').replaceChildren(el('div', {}, el('h2', {}, titre), ...contenu));
  scrollTo(0, 0);
}
const choix = (titre, aide, action) => el('button', { className: 'choix', onclick: action }, el('b', {}, titre), el('span', {}, aide));
const bouton = (t, f, c) => el('button', { type: 'button', className: c || '', onclick: f }, t);

// photo = true : ouvre l'appareil photo ; sinon la galerie
function choisirImage(photo, suite) {
  const i = el('input', { type: 'file', accept: 'image/*' });
  if (photo) i.setAttribute('capture', 'environment');
  i.onchange = () => { if (i.files[0]) suite(i.files[0]); };
  i.click();
}

async function reduire(blob, max) {
  const i = await createImageBitmap(blob), k = Math.min(1, max / Math.max(i.width, i.height));
  const c = el('canvas', { width: i.width * k, height: i.height * k });
  c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9).split(',')[1];
}

async function lirePage(fichier, avant) {
  status('Lecture du texte…');
  try {
    const { text } = await natif('ocr', { image: await reduire(fichier, 2400) });
    relire([avant, text].filter(Boolean).join('\n'));
  } catch (e) { status('Lecture impossible : ' + e.message); }
}

function relire(texte, source) {
  const zone = el('textarea', { rows: 16, value: texte });
  zone.style.width = '100%';
  ecran('Vérifier le texte',
    el('p', { className: 'm' }, 'Corrigez les erreurs, supprimez ce qui est en trop, puis créez la fiche.'),
    zone,
    el('div', { className: 'bar' },
      bouton('Créer la fiche', () => creer(zone.value, source), 'p'),
      bouton('+ Page suivante', () => choisirImage(true, f => lirePage(f, zone.value))),
      bouton('Annuler', () => document.body.classList.remove('open'))));
}

function creer(texte, source) {
  const t = texte.trim();
  if (!t) return status('La zone est vide.');
  const liste = candidates(t);
  const ouvrir = r => { status(''); edit(null, { ...r, ...source }); };
  if (liste.length === 1) return ouvrir(liste[0]);
  if (liste.length > 1) return ecran(liste.length + ' recettes trouvées', ...liste.map(r => choix(r.title, 'Toucher pour vérifier et enregistrer', () => ouvrir(r))));
  const l = lines(t);
  ouvrir({ title: l[0].slice(0, 120), ing: '', steps: l.slice(1).join('\n') });
  status('Découpage automatique impossible : le texte est dans « Étapes ».');
}

function ajouter() {
  ecran('Nouvelle recette',
    choix('📖 Lire une page de magazine', 'Photographier la page, puis corriger le texte', () => choisirImage(true, f => lirePage(f))),
    choix('📷 Photographier un plat', 'La photo illustre une nouvelle fiche', () => choisirImage(true, nouvelleAvecPhoto)),
    choix('✏️ Saisir à la main', 'Une fiche vide', () => edit()),
    choix('🌐 Depuis internet', 'Coller une adresse ou le texte d’une recette', importView),
    choix('🖼 Lire une page de la galerie', 'Une photo ou capture d’écran déjà enregistrée', () => choisirImage(false, f => lirePage(f))));
}

async function nouvelleAvecPhoto(f) {
  try {
    const n = 'photo-' + Date.now() + '.jpg';
    await putPhoto(n, await shrink(f));
    edit(null, { pics: [n], alt: [n], manual: true });
  } catch (e) { status('Photo illisible : ' + e); }
}

tools = r => el('div', { className: 'bar' },
  bouton('📷 Prendre une photo', () => choisirImage(true, f => setPhoto(r, f)), 'p'),
  bouton('🖼 Galerie', () => choisirImage(false, f => setPhoto(r, f))),
  url(r) ? bouton('Retirer la photo', () => { r.pics = []; r.alt = []; r.manual = true; save(); draw(); show(); }) : '');

importView = () => {
  const zone = el('textarea', { rows: 8, placeholder: 'Adresse de la page, ou texte de la recette' });
  zone.style.width = '100%';
  ecran('Depuis internet',
    el('p', { className: 'm' }, 'Vous pouvez aussi toucher « Partager » dans Pinterest ou le navigateur, puis choisir « Mon carnet ».'),
    zone,
    el('div', { className: 'bar' }, bouton('Analyser', () => recu(zone.value), 'p'), bouton('Annuler', () => document.body.classList.remove('open'))));
};

// ---------- Partage et pages web ----------
const PINTEREST = /(^|\.)(pin\.it|pinterest\.[a-z.]+)$/i;
const hote = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const lirePageWeb = u => natif('fetch', { url: u });

function lienOrigine(html) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  const trouves = [d.querySelector('meta[property="og:see_also"]')?.content,
    ...[...html.matchAll(/"link"\s*:\s*("https?:(?:[^"\\]|\\.)*")/g)].map(m => { try { return JSON.parse(m[1]); } catch (e) { return ''; } })];
  return trouves.find(u => u && /^https?:/.test(u) && !PINTEREST.test(hote(u)) && !/pinimg\./.test(u));
}

// Lit une page de blog par ses titres : Ingrédients, puis Préparation ; ignore l'histoire, la FAQ, les commentaires.
function parSections(corps, titrePage) {
  const niv = e => /^H\d$/.test(e.tagName) ? +e.tagName[1] : 0;
  const blocs = [...corps.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,dt,dd')].filter(e => !e.querySelector('h1,h2,h3,h4,h5,h6,p,li'));
  const ING = /^(les )?ingr[ée]dients?\b/i, STEP = /^(la |les )?(pr[ée]paration|[ée]tapes?|instructions|r[ée]alisation|m[ée]thode|proc[ée]dure)\b/i;
  const sortie = []; let cur = null, etat = '', nivIng = 0, nivEtape = 0, dernier = '';
  for (const e of blocs) {
    const t = clean(e.innerHTML); if (!t) continue;
    const un = lines(t)[0];
    let lv = niv(e);
    if (!lv && e.tagName === 'P' && e.children.length === 1 && /^(STRONG|B)$/.test(e.firstElementChild.tagName) && lines(t).length === 1 && un.length < 80 && !/[.!?]$/.test(un)) lv = 7;
    if (lv) {
      const hd = un.replace(/[\s:]+$/, '');
      if (ING.test(hd) && hd.length < 60) { cur = { title: sortie.length ? dernier : titrePage, ing: [], steps: [] }; sortie.push(cur); etat = 'i'; nivIng = lv; continue; }
      if (cur && STEP.test(hd) && hd.length < 90) { etat = 's'; nivEtape = lv; continue; }
      if (cur && etat) {
        const ref = etat === 'i' ? nivIng : nivEtape;
        if (lv < 7 && lv <= ref) { etat = ''; dernier = hd; continue; }
        (etat === 'i' ? cur.ing : cur.steps).push('# ' + hd); continue;
      }
      dernier = hd; continue;
    }
    if (!cur || !etat) continue;
    for (const l of lines(t)) {
      if (etat === 'i') cur.ing.push(l.replace(/^[•▢□*·-]\s*/, ''));
      else if (!/\b(FAQ|abonne[zr]?|newsletter|commentaires?|partagez|pinterest|instagram|facebook)\b/i.test(l)) cur.steps.push(l.replace(/^(\d+\s*[.)]|[ée]tape \d+\s*:?)\s*/i, ''));
    }
  }
  return sortie.filter(r => r.ing.filter(x => x[0] !== '#').length > 1 && r.steps.length)
    .map(r => ({ title: (r.title || 'Recette').slice(0, 120), ing: r.ing.join('\n'), steps: r.steps.join('\n') }));
}

function recetteDeLaPage(html, adresse) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  for (const s of d.querySelectorAll('script[type="application/ld+json"]')) {
    try { const r = fromLd(JSON.parse(s.textContent), adresse); if (r) return [r]; } catch (e) { }
  }
  const titrePage = clean(d.querySelector('meta[property="og:title"]')?.content || d.querySelector('h1')?.textContent || '')
    .replace(/\s+[-|–—]\s+[^-|–—]{2,40}$/, '');
  d.querySelectorAll('script,style,nav,header,footer,aside,form,#comments,.comments,.comment-list,.sharedaddy,.related,.yarpp-related,[class*="comment"],[class*="related"],[class*="share"]').forEach(x => x.remove());
  const corps = d.querySelector('.entry-content') || d.querySelector('article') || d.querySelector('main') || d.body;
  const parTitres = parSections(corps, titrePage);
  if (parTitres.length) return parTitres;
  corps.querySelectorAll('p,li,h1,h2,h3,h4,br,div,tr').forEach(x => x.append('\n'));
  return split(corps.textContent);
}

// Cherche la photo de la recette : d'abord la page du site, puis l'épingle Pinterest.
async function imageDe(pages) {
  for (const [html, base] of pages) {
    if (!html) continue;
    const d = new DOMParser().parseFromString(html, 'text/html');
    const adresses = [d.querySelector('meta[property="og:image"]')?.content, d.querySelector('meta[name="twitter:image"]')?.content,
      d.querySelector('link[rel="image_src"]')?.href,
      ...[...d.querySelectorAll('article img, .entry-content img')].map(i => i.getAttribute('data-src') || i.getAttribute('data-lazy-src') || i.getAttribute('src'))]
      .filter(x => x && !/^data:|\.svg(\?|$)|avatar|logo|gravatar/i.test(x)).slice(0, 6);
    for (const a of adresses) {
      try {
        const u = new URL(a, base).href;
        const { base64 } = await natif('fetch', { url: u, binary: true });
        const b = await (await fetch('data:image/jpeg;base64,' + base64)).blob();
        if (b.size < 8000) continue;
        const n = 'photo-' + Date.now() + '.jpg';
        await putPhoto(n, await shrink(b));
        return n;
      } catch (e) { }
    }
  }
  return null;
}

function apercu(n) {
  status(n ? 'Photo trouvée et ajoutée à la fiche.' : 'Aucune photo trouvée sur cette page : vous pourrez en ajouter une après l’enregistrement.');
  if (n) $('#view h2').after(el('img', { src: url({ pics: [n] }), className: 'photo' }));
}

async function recu(texte) {
  const t = (texte || '').trim();
  if (!t) return status('La zone est vide.');
  const lien = (t.match(/https?:\/\/\S+/) || [])[0];
  // un long texte collé est lu directement, même s'il contient une adresse
  if (!lien || lines(t).length > 3) return relire(t);
  status('Lecture de la page…');
  try {
    let page = await lirePageWeb(lien), adresse = page.url;
    const pageEpingle = PINTEREST.test(hote(adresse)) ? page.body : null;
    if (pageEpingle) {
      const origine = lienOrigine(pageEpingle);
      if (origine) { try { page = await lirePageWeb(origine); adresse = page.url; } catch (e) { adresse = origine; page = { body: '' }; } }
    }
    const liste = recetteDeLaPage(page.body, adresse);
    status('Recherche de la photo…');
    const image = await imageDe([[page.body, adresse], [pageEpingle, lien]]);
    const extra = { sourceUrl: adresse, sourceName: hote(adresse), ...(image ? { pics: [image], alt: [image], manual: true } : {}) };
    status('');
    if (liste.length === 1) { edit(null, { ...liste[0], ...extra }); return apercu(image); }
    if (liste.length > 1) return ecran(liste.length + ' recettes trouvées', ...liste.map(r => choix(r.title, 'Toucher pour vérifier', () => edit(null, { ...r, ...extra }))));
    edit(null, { title: '', ...extra }); apercu(image);
    status('Recette non lue sur cette page. L’image et le lien sont gardés : complétez la fiche.');
  } catch (e) { status('Page inaccessible : ' + e.message + '\nVérifiez la connexion internet.'); }
}

async function partage() {
  const { text } = await natif('getShared');
  if (text) recu(text);
}
window.carnetShared = partage;

// ---------- Menu, sauvegarde, impression, bouton retour ----------
function menu() {
  ecran('Menu',
    choix('Restaurer une sauvegarde', 'Reprendre le carnet du PC (remplace celui du téléphone)', () => $('#load').click()),
    choix('Ajouter un fichier de recettes', 'Ajoute sans rien remplacer', () => $('#add').click()),
    choix('Sauvegarder le carnet', 'Enregistrer un fichier avec les recettes et les photos', backup),
    choix('Changer le tri', $('#sort').value ? 'Actuellement : par numéro' : 'Actuellement : de A à Z', () => { $('#sort').value = $('#sort').value ? '' : 'n'; draw(); menu(); }));
}

backup = async () => {
  try {
    status('Préparation de la sauvegarde…');
    const p = {};
    for (const [k, b] of photos) p[k] = await data64(b);
    await natif('saveFile', { name: 'mes-recettes-' + new Date().toISOString().slice(0, 10) + '.json', text: JSON.stringify({ ...S, photos: p }) });
    status('Sauvegarde enregistrée.');
  } catch (e) { status(e.message === 'annulé' ? '' : 'Sauvegarde impossible : ' + e.message); }
};
window.print = () => natif('print');
window.carnetBack = () => {
  if (!document.body.classList.contains('open')) return false;
  document.body.classList.remove('open');
  status('');
  return true;
};

pret.then(() => { puces(); partage(); });
