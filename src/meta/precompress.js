'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const os = require('os');
const util = require('util');
const winston = require('winston');

const brotliCompress = util.promisify(zlib.brotliCompress);
const gzipCompress = util.promisify(zlib.gzip);

const Precompress = module.exports;

// Text-based asset types that compress well; binary formats (woff2, png, …)
// are already compressed and are left alone.
Precompress.compressibleExtensions = /\.(?:js|mjs|css|json|svg|xml|txt|html|webmanifest|map|ico)$/i;

const MIN_SIZE = 1024; // below this, compression overhead outweighs the savings

function walk(dir, out) {
	let entries;
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch (err) {
		return out;
	}
	for (const entry of entries) {
		// Never follow symlinks: plugin statics are linked out of node_modules
		// and sibling files must not be written into package directories.
		if (entry.isSymbolicLink()) {
			continue;
		}
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			walk(full, out);
		} else if (entry.isFile() && Precompress.compressibleExtensions.test(entry.name)) {
			out.push(full);
		}
	}
	return out;
}

async function compressFile(file) {
	const stat = await fs.promises.stat(file);
	if (stat.size < MIN_SIZE) {
		return false;
	}
	const targets = [
		{ ext: '.br', compress: source => brotliCompress(source, {
			params: {
				[zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
				[zlib.constants.BROTLI_PARAM_SIZE_HINT]: stat.size,
			},
		}) },
		{ ext: '.gz', compress: source => gzipCompress(source, { level: zlib.constants.Z_BEST_COMPRESSION }) },
	];

	let source = null;
	let compressed = false;
	for (const target of targets) {
		const sibling = `${file}${target.ext}`;
		let siblingStat = null;
		try {
			// eslint-disable-next-line no-await-in-loop
			siblingStat = await fs.promises.stat(sibling);
		} catch (err) {
			// no sibling yet
		}
		if (siblingStat && siblingStat.mtimeMs >= stat.mtimeMs) {
			continue; // already up to date
		}
		if (source === null) {
			// eslint-disable-next-line no-await-in-loop
			source = await fs.promises.readFile(file);
		}
		// eslint-disable-next-line no-await-in-loop
		const output = await target.compress(source);
		if (output.length < stat.size) {
			// eslint-disable-next-line no-await-in-loop
			await fs.promises.writeFile(sibling, output);
			compressed = true;
		}
	}
	return compressed;
}

/**
 * Walk the built asset directory and write .br / .gz siblings next to every
 * compressible file, so the webserver can serve precompressed responses
 * without spending CPU per request. Incremental: an up-to-date sibling is
 * skipped, so rebuilds only re-compress what changed.
 */
Precompress.build = async function () {
	const root = path.join(__dirname, '../../build/public');
	const files = walk(root, []).filter(file => (
		// build/public/src is webpack's input tree, not a served asset dir;
		// sibling files there would pollute webpack's dynamic-import contexts
		!file.startsWith(path.join(root, 'src') + path.sep)
	));
	const concurrency = Math.max(2, os.cpus().length);
	let index = 0;
	let done = 0;
	const start = Date.now();
	async function worker() {
		while (index < files.length) {
			const file = files[index];
			index += 1;
			try {
				// eslint-disable-next-line no-await-in-loop
				const did = await compressFile(file);
				if (did) {
					done += 1;
				}
			} catch (err) {
				winston.warn(`[build] Unable to precompress ${file}: ${err.message}`);
			}
		}
	}
	await Promise.all(Array.from({ length: concurrency }, () => worker()));
	winston.info(`[build] Precompressed ${done} static assets in ${(Date.now() - start) / 1000}sec`);
};
