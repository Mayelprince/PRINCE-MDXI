const fs = require('node:fs');
const path = require('node:path');

const packageRoot = path.resolve(__dirname, '..', 'node_modules', 'prince-baileys');
const packageJsonPath = path.join(packageRoot, 'package.json');
const receivePath = path.join(packageRoot, 'lib', 'Socket', 'messages-recv.js');

if (!fs.existsSync(packageJsonPath) || !fs.existsSync(receivePath)) {
    throw new Error('prince-baileys 1.1.7 is not installed where expected; cannot apply self-group retry fix.');
}

const installedPackage = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
if (installedPackage.version !== '1.1.7') {
    throw new Error(`Expected prince-baileys 1.1.7, found ${installedPackage.version}; refusing to patch an unverified version.`);
}

let source = fs.readFileSync(receivePath, 'utf8');
const original = `if (msg.key.fromMe) {
              logger.debug({ key: msg.key }, "undecryptable fromMe message: acking without a retry receipt");`;
// The upstream self-message fast path bypasses retry recovery, so paired-device
// group messages can be lost when this linked device lacks the sender-key state.
// Keep the fast path for DMs; group messages must reach the normal retry handler.
const patched = `if (msg.key.fromMe && !(0, import_WABinary.isJidGroup)(msg.key.remoteJid)) {
              logger.debug({ key: msg.key }, "undecryptable fromMe message: acking without a retry receipt");`;

if (source.includes(patched)) {
    console.log('Applied Baileys self-group retry fix is already present.');
} else if (source.includes(original)) {
    source = source.replace(original, patched);
    fs.writeFileSync(receivePath, source);
    console.log('Applied Baileys self-group retry fix.');
} else {
    throw new Error('Could not find the expected Baileys decryption branch; refusing to apply a partial patch.');
}
