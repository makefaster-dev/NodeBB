'use strict';

const fs = require('fs');
const path = require('path');
const winston = require('winston');

const utils = require('../utils');

const Split = module.exports;

// Codepoints per generated chunk. Smaller chunks mean a page downloads
// closer to only the glyphs it paints, at the cost of more @font-face rules.
const CHUNK_SIZE = 64;

const STYLE_FONTS = {
	solid: { file: 'fa-solid-900', family: 'Font Awesome 7 Free', weight: 900 },
	regular: { file: 'fa-regular-400', family: 'Font Awesome 7 Free', weight: 400 },
	brands: { file: 'fa-brands-400', family: 'Font Awesome 7 Brands', weight: 400 },
};

function parseCodepoint(value) {
	const parsed = parseInt(String(value).replace(/^u\+?/i, ''), 16);
	return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Every codepoint each style's font is expected to serve, from the icon
 * metadata that ships with the icon package (including legacy alias
 * codepoints). Full coverage is what makes the split safe: any glyph a page
 * uses — even one configured at runtime — resolves to one of the chunks.
 */
function codepointsByStyle(fontawesomePath, styles) {
	const metadata = JSON.parse(fs.readFileSync(path.join(fontawesomePath, 'metadata/icon-families.json'), 'utf8'));
	const result = {};
	styles.forEach((style) => { result[style] = new Set(); });

	for (const data of Object.values(metadata)) {
		const freeStyles = (data.familyStylesByLicense && data.familyStylesByLicense.free) || [];
		const codepoints = [parseCodepoint(data.unicode)];
		const uni = data.aliases && data.aliases.unicodes;
		if (uni) {
			for (const list of [uni.composite, uni.secondary, uni.primary]) {
				(list || []).forEach(value => codepoints.push(parseCodepoint(value)));
			}
		}
		for (const entry of freeStyles) {
			const style = entry.family === 'brands' ? 'brands' : entry.style;
			if (result[style]) {
				codepoints.forEach((cp) => {
					if (cp !== null) {
						result[style].add(cp);
					}
				});
			}
		}
	}
	return result;
}

function toRanges(codepoints) {
	const sorted = [...codepoints].sort((a, b) => a - b);
	const ranges = [];
	for (const cp of sorted) {
		const last = ranges[ranges.length - 1];
		if (last && cp === last[1] + 1) {
			last[1] = cp;
		} else {
			ranges.push([cp, cp]);
		}
	}
	return ranges.map(([start, end]) => (
		start === end ? `U+${start.toString(16)}` : `U+${start.toString(16)}-${end.toString(16)}`
	)).join(',');
}

function chunk(array, size) {
	const chunks = [];
	for (let i = 0; i < array.length; i += size) {
		chunks.push(array.slice(i, i + size));
	}
	return chunks;
}

/**
 * Split each icon-font file into unicode-range chunks so a page downloads
 * only the chunks containing glyphs it actually paints, instead of the whole
 * icon set. The generated faces are appended after the stock ones, so they
 * take precedence wherever they cover a codepoint while the stock face stays
 * as a fallback for anything unexpected.
 *
 * Writes chunk woff2 files next to the copied webfonts and returns the
 * generated @font-face css (empty string when nothing could be split).
 */
Split.build = async function (webfontsDir) {
	let subsetFont;
	try {
		// eslint-disable-next-line import/no-unresolved
		subsetFont = require('subset-font');
	} catch (err) {
		winston.warn('[build] subset-font not installed, skipping icon font splitting');
		return '';
	}

	const styles = utils.getFontawesomeStyles().filter(style => STYLE_FONTS.hasOwnProperty(style));
	const codepoints = codepointsByStyle(utils.getFontawesomePath(), styles);
	const rules = [];

	for (const style of styles) {
		const { file, family, weight } = STYLE_FONTS[style];
		const sourcePath = path.join(webfontsDir, `${file}.woff2`);
		let source;
		try {
			// eslint-disable-next-line no-await-in-loop
			source = await fs.promises.readFile(sourcePath);
		} catch (err) {
			continue;
		}
		const chunks = chunk([...codepoints[style]].sort((a, b) => a - b), CHUNK_SIZE);
		for (let i = 0; i < chunks.length; i++) {
			const chunkName = `${file}.split-${i}.woff2`;
			const chunkPath = path.join(webfontsDir, chunkName);
			// eslint-disable-next-line no-await-in-loop
			const exists = await fs.promises.stat(chunkPath).catch(() => null);
			if (!exists || exists.mtimeMs < (await fs.promises.stat(sourcePath)).mtimeMs) {
				// eslint-disable-next-line no-await-in-loop
				const subset = await subsetFont(source, chunks[i].map(cp => String.fromCodePoint(cp)).join(''), { targetFormat: 'woff2' });
				// eslint-disable-next-line no-await-in-loop
				await fs.promises.writeFile(chunkPath, subset);
			}
			rules.push([
				'@font-face {',
				`  font-family: "${family}";`,
				'  font-style: normal;',
				`  font-weight: ${weight};`,
				'  font-display: block;',
				`  src: url("./fontawesome/webfonts/${chunkName}") format("woff2");`,
				`  unicode-range: ${toRanges(chunks[i])};`,
				'}',
			].join('\n'));
		}
	}
	return rules.join('\n');
};
