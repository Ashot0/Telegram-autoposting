const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const prebuildFingerprint = require('./prebuild-fingerprint');

const root = path.resolve(__dirname, '..');
if (process.platform === 'win32' && !process.env.AUTOPOST_MAPPED_BUILD) {
	let drive;
	for (const letter of 'RSTUVWXYZ') {
		if (fs.existsSync(`${letter}:\\`)) continue;
		const result = spawnSync('subst', [`${letter}:`, path.dirname(root)]);
		if (result.status === 0) { drive = `${letter}:\\`; break; }
	}
	if (!drive) {
		console.error('Не удалось создать временный короткий путь для Android-сборки (SUBST).');
		process.exit(1);
	}
	let status = 1;
	try {
		const mappedRoot = path.join(drive, path.basename(root));
		const preload = path.join(mappedRoot, 'scripts', 'preserve-subst.js');
		const result = spawnSync(process.execPath, [path.join(mappedRoot, 'scripts', 'build-android.js')], {
			cwd: mappedRoot,
			env: { ...process.env, AUTOPOST_MAPPED_BUILD: '1', AUTOPOST_SOURCE_ROOT: root,
				AUTOPOST_MAPPED_ROOT: mappedRoot,
				NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --require=${preload}`.trim() },
			stdio: 'inherit',
		});
		if (result.error) console.error(result.error.message);
		status = result.status ?? 1;
	} finally {
		spawnSync('subst', [drive.slice(0, 2), '/D']);
	}
	process.exit(status);
}

const android = path.join(root, 'android');
const expoCli = path.join(root, 'node_modules', 'expo', 'bin', 'cli');
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
	(process.platform === 'win32'
		? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Android', 'Sdk')
		: path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk'));

function isJdk17(home) {
	try {
		return /^JAVA_VERSION="17(?:\.|\")/m.test(fs.readFileSync(path.join(home, 'release'), 'utf8'));
	} catch { return false; }
}

const jdkRoots = [
	path.join(process.env.GRADLE_USER_HOME || path.join(os.homedir(), '.gradle'), 'jdks'),
	...(process.platform === 'win32' ? [
		path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Eclipse Adoptium'),
		path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Android', 'Android Studio', 'jbr'),
	] : []),
];
let javaHome = isJdk17(process.env.JAVA_HOME || '') ? process.env.JAVA_HOME : null;
for (const directory of jdkRoots) {
	if (javaHome || !fs.existsSync(directory)) continue;
	if (isJdk17(directory)) { javaHome = directory; break; }
	javaHome = fs.readdirSync(directory, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => path.join(directory, entry.name))
		.find(isJdk17) || null;
}

if (!fs.existsSync(expoCli)) {
	console.error('Сначала выполните npm ci в папке mobile.');
	process.exit(1);
}
if (!fs.existsSync(sdk)) {
	console.error(`Android SDK не найден: ${sdk}. Установите Android SDK или задайте ANDROID_HOME.`);
	process.exit(1);
}
if (!javaHome) {
	console.error('Нужна JDK 17. Установите её и задайте JAVA_HOME перед сборкой.');
	process.exit(1);
}

const env = { ...process.env, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk, JAVA_HOME: javaHome,
	PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH || ''}`, CI: '1', EXPO_NO_TELEMETRY: '1' };
console.log(`Android SDK: ${sdk}\nJDK 17: ${javaHome}`);
function run(command, args, cwd, shell = false) {
	const result = spawnSync(command, args, { cwd, env, shell, stdio: 'inherit' });
	if (result.error) console.error(result.error.message);
	if (result.error || result.status !== 0) process.exit(result.status || 1);
}

const gradlew = process.platform === 'win32' ? 'gradlew.bat' : 'gradlew';
const shortPathMarker = path.join(android, '.autopost-short-path');
const fingerprint = prebuildFingerprint(root);
if (!fs.existsSync(path.join(android, gradlew)) ||
	!fs.existsSync(shortPathMarker) || fs.readFileSync(shortPathMarker, 'utf8') !== fingerprint) {
	const packageFile = path.join(root, 'package.json');
	const packageBefore = fs.readFileSync(packageFile, 'utf8');
	run(process.execPath, [expoCli, 'prebuild', '--platform', 'android', '--no-install'], root);
	const packageAfter = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
	const original = JSON.parse(packageBefore);
	packageAfter.scripts.android = original.scripts.android;
	packageAfter.scripts.ios = original.scripts.ios;
	if (JSON.stringify(packageAfter) === JSON.stringify(original)) fs.writeFileSync(packageFile, packageBefore);
	fs.writeFileSync(shortPathMarker, fingerprint);
}
run(process.platform === 'win32' ? gradlew : `./${gradlew}`, [':app:assembleRelease'], android, process.platform === 'win32');

const source = path.join(android, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const output = path.join(process.env.AUTOPOST_SOURCE_ROOT || root, 'dist', 'autopost-control.apk');
if (!fs.existsSync(source)) {
	console.error(`Gradle завершился без APK: ${source}`);
	process.exit(1);
}
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.copyFileSync(source, output);
console.log(`Готовый APK: ${output}`);
