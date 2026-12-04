const { writeFile } = require('node:fs/promises');

const templates = /^ppt\/(?:notesMasters\/notesMaster|notesSlides\/notesSlide|slideMasters\/slideMaster|slideLayouts\/slideLayout)\d+\.xml$/;
const footerPlaceholder = /<p:ph\b[^>]*\btype="(?:dt|ftr|sldNum)"/;

async function writePptx(presentation, fileName) {
  const zip = await require('jszip').loadAsync(await presentation.write({outputType: 'nodebuffer'}));
  // PptxGenJS adds template dates and slide numbers even when the slide has no notes.
  await Promise.all(zip.file(templates).map(async part => {
    const xml = await part.async('string');
    const cleaned = xml.replace(/<p:sp(?:\s[^>]*)?>[\s\S]*?<\/p:sp>/g,
      shape => footerPlaceholder.test(shape) ? '' : shape);
    if (cleaned !== xml) zip.file(part.name, cleaned);
  }));
  await writeFile(fileName, await zip.generateAsync({type: 'nodebuffer'}));
  return fileName;
}

module.exports = { writePptx };
