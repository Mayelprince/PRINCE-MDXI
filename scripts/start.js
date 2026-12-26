'use strict';
// Plain-text bootstrap for the (obfuscated) prince-mdx.js loader.
//
// Hosts install dependencies once at deploy time. If package.json gains a
// dependency later, or node_modules is incomplete, the loader/core would
// crash with "Cannot find module". This checks every dependency in
// package.json before starting and installs only the missing ones, once.
// A marker file with the package.json hash prevents install loops; on
// failure the bot still tries to start and the log says what is missing.
// Core updates (.update) are covered separately by lib/ensure-deps.js,
// which ships with the core files from DATA-BASE.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');

function ensurePackageDeps() {
    let pkg;
    try {
        pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    } catch (_) {
        return;
    }
    const deps = pkg.dependencies || {};
    const missing = Object.keys(deps).filter(
        (name) => !fs.existsSync(path.join(root, 'node_modules', name, 'package.json'))
    );
    if (!missing.length) return;

    const hash = crypto.createHash('sha256')
        .update(JSON.stringify(deps) + '|' + missing.slice().sort().join(','))
        .digest('hex');
    const markerPath = path.join(root, '.prince-shell-deps.json');
    try {
        const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
        if (marker && marker.hash === hash) {
            console.log(`[deps] Still missing: ${missing.join(', ')} (install already attempted; run "npm install" manually)`);
            return;
        }
    } catch (_) { /* no marker yet */ }

    console.log(`[deps] Missing packages: ${missing.join(', ')}`);
    console.log('[deps] Installing them now (first start can take a few minutes)...');
    let ok = false;
    try {
        const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
        const res = spawnSync(npm, ['install', '--no-audit', '--no-fund'], {
            cwd: root,
            stdio: 'inherit',
            timeout: 10 * 60 * 1000,
        });
        ok = !res.error && res.status === 0;
        if (!ok) console.log(`[deps] npm install failed${res.error ? `: ${res.error.message}` : ` (exit ${res.status})`}`);
    } catch (e) {
        console.log(`[deps] npm install failed: ${e.message}`);
    }
    try {
        fs.writeFileSync(markerPath, JSON.stringify({ hash, missing, ok, at: new Date().toISOString() }, null, 2));
    } catch (_) { /* read-only host: best effort */ }
    if (ok) console.log('[deps] All dependencies installed ✅');
}

// If a previous update/install died halfway (core missing or empty) but
// the safe updater kept a backup, restore it instead of letting the
// loader re-download file-by-file into a half-installed bot.
function restoreBackupIfCoreIncomplete() {
    const backup = path.join(root, '.prince-backup');
    if (!fs.existsSync(path.join(backup, 'index.js'))) return;
    const incomplete = ['index.js', 'lib', 'plugins'].some((entry) => {
        const p = path.join(root, entry);
        try {
            return !fs.existsSync(p) ||
                (fs.statSync(p).isDirectory() && fs.readdirSync(p).length === 0);
        } catch (_) {
            return true;
        }
    });
    if (!incomplete) return;
    console.log('[update] Core files incomplete; restoring previous version from .prince-backup...');
    for (const entry of ['index.js', 'logger.js', 'command.js', 'lib', 'plugins']) {
        const src = path.join(backup, entry);
        if (!fs.existsSync(src)) continue;
        try {
            fs.rmSync(path.join(root, entry), { recursive: true, force: true });
            fs.cpSync(src, path.join(root, entry), { recursive: true });
        } catch (e) {
            console.log(`[update] Could not restore ${entry}: ${e.message}`);
        }
    }
    console.log('[update] Previous version restored. Run the update command again when the network is stable.');
}

restoreBackupIfCoreIncomplete();
ensurePackageDeps();
require('../prince-mdx.js');
