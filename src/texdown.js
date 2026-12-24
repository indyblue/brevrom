const path = require('node:path');
const root = path.resolve(process.env.TD_ROOT || path.join(__dirname, '../../root'));
module.exports = { root, td: require(path.join(root, 'texdown/node')) };
