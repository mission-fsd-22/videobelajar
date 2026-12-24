# VideoBelajar

## Code style

JavaScript uses ESLint's recommended rules. Prettier formats JavaScript, CSS, and HTML with two-space indentation, single quotes in JavaScript, and a 100-character print width. Generated output, dependencies, and local Atlas files are excluded.

Run `npm run format` after editing source files. Run `npm run check` to verify formatting and linting without changing files.

The project tests remain available through `npm run test:m3`, `npm run test:m4-wp11`, and `npm run test:m4-wp12`.

The Prettier check excludes five unchanged legacy files named in `.prettierignore` under the M4-WP12 baseline amendment. A later ticket changing one of those files must format and check it.
`.gitattributes` keeps checked-out JavaScript, CSS, HTML, and JSON files on LF line endings so the same check works on Windows.
