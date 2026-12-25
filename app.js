const { PDFDocument, degrees } = PDFLib;
pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const $ = (id) => document.getElementById(id);
let pages = []; // { doc, index, name, canvas, rotation, selected }
let dragged = null;

async function addFiles(files) {
  const errors = [];
  for (const file of files) {
    $('status').textContent = `Lecture de ${file.name}…`;
    try {
      const bytes = await file.arrayBuffer();
      const doc = await PDFDocument.load(bytes);
      // isEvalSupported: false bloque la faille CVE-2024-4367 de pdf.js 3.x
      const preview = await pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
      for (let index = 0; index < preview.numPages; index++) {
        const page = await preview.getPage(index + 1);
        const viewport = page.getViewport({ scale: 0.35 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        pages.push({ doc, index, name: `${file.name} – p. ${index + 1}`, canvas, rotation: 0, selected: false });
      }
    } catch {
      errors.push(file.name);
    }
  }
  $('status').textContent = errors.length
    ? `Impossible de lire (fichier abîmé ou protégé) : ${errors.join(', ')}` : '';
  render();
}

function move(from, to) {
  if (to < 0 || to >= pages.length) return;
  pages.splice(to, 0, ...pages.splice(from, 1));
  render();
}

function button(label, title, action) {
  const b = document.createElement('button');
  b.textContent = label;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.onclick = action;
  return b;
}

function render() {
  $('pages').replaceChildren(...pages.map((p, i) => {
    const li = document.createElement('li');
    li.draggable = true;
    li.className = p.selected ? 'selected' : '';
    li.ondragstart = (e) => { dragged = i; e.dataTransfer.setData('text/plain', i); };
    li.ondragend = () => { dragged = null; };
    li.ondragover = (e) => e.preventDefault();
    li.ondrop = (e) => { e.preventDefault(); if (dragged !== null) move(dragged, i); };

    const thumb = button('', `Sélectionner ${p.name}`, () => { p.selected = !p.selected; render(); });
    thumb.className = 'thumb';
    thumb.setAttribute('aria-pressed', p.selected);
    p.canvas.style.transform = `rotate(${p.rotation}deg)`;
    thumb.append(p.canvas);

    const name = document.createElement('p');
    name.className = 'name';
    name.textContent = name.title = p.name;

    const tools = document.createElement('div');
    tools.className = 'tools';
    tools.append(
      button('←', 'Déplacer avant', () => move(i, i - 1)),
      button('↻', 'Pivoter', () => { p.rotation += 90; render(); }),
      button('✕', 'Supprimer la page', () => { pages.splice(i, 1); render(); }),
      button('→', 'Déplacer après', () => move(i, i + 1)),
    );
    li.append(thumb, name, tools);
    return li;
  }));
  const selected = pages.filter((p) => p.selected).length;
  $('bar').hidden = !pages.length;
  $('count').textContent = `${pages.length} page(s), ${selected} sélectionnée(s)`;
  $('extract').disabled = !selected;
}

async function download(list, filename) {
  $('status').textContent = 'Création du PDF…';
  try {
    const out = await PDFDocument.create();
    // Copie groupée par fichier source pour ne pas dupliquer polices et images
    const copies = new Map();
    for (const doc of new Set(list.map((p) => p.doc))) {
      const own = list.filter((p) => p.doc === doc);
      const copied = await out.copyPages(doc, own.map((p) => p.index));
      own.forEach((p, i) => copies.set(p, copied[i]));
    }
    for (const p of list) {
      const page = copies.get(p);
      page.setRotation(degrees((page.getRotation().angle + p.rotation) % 360));
      out.addPage(page);
    }
    const url = URL.createObjectURL(new Blob([await out.save()], { type: 'application/pdf' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    $('status').textContent = `${filename} est prêt.`;
  } catch (error) {
    $('status').textContent = `La création a échoué : ${error.message}`;
  }
}

$('input').onchange = async (e) => { await addFiles([...e.target.files]); e.target.value = ''; };
$('drop').ondragover = (e) => { e.preventDefault(); $('drop').classList.add('over'); };
$('drop').ondragleave = () => $('drop').classList.remove('over');
$('drop').ondrop = (e) => {
  e.preventDefault();
  $('drop').classList.remove('over');
  addFiles([...e.dataTransfer.files]);
};
$('merge').onclick = () => download(pages, 'fusion.pdf');
$('extract').onclick = () => download(pages.filter((p) => p.selected), 'extrait.pdf');
$('clear').onclick = () => { pages = []; $('status').textContent = ''; render(); };
