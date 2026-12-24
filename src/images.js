const fs = require('node:fs');
const path = require('node:path');
const { names } = require('./office');

// Office lists keep their original PNG names. A sibling SVG is the approved master.
const images = new Map(
  names('assets/images')
    .filter((name) => /\.(png|svg|jpe?g)$/i.test(name))
    .map((name) => [name, path.join(__dirname, '../assets/images', name)]),
);
function master(name) {
  const svg = name.replace(/\.png$/, '.svg');
  if (images.has(svg)) return svg;
  if (images.has(name)) return name;
  throw Error('Missing image ' + name);
}

function printImages() {
  return new Map([...images.keys()].map((name) => [name, images.get(master(name))]));
}

// Register only the illustrations used by this edition, once per output path.
function digitalImages(root, mode, assets, files, prefix = '') {
  return (name) => {
    const source = master(name);
    const convert = mode === 'png' && source.endsWith('.svg');
    const url = 'images/' + (convert ? source.replace(/\.svg$/, '.png') : source);
    const dest = prefix + url;
    if (!assets.has(dest) && !files.has(dest)) {
      const file = images.get(source);
      if (convert) {
        const { svgToPng } = require(path.join(root, 'chant/src/node.js'));
        files.set(dest, svgToPng(fs.readFileSync(file, 'utf8')).png);
      } else assets.set(dest, file);
    }
    return url;
  };
}
module.exports = { printImages, digitalImages };
