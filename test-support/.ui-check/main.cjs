
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),assert=require('node:assert/strict');
app.whenReady().then(async()=>{const win=new BrowserWindow({show:false,width:1280,height:900,webPreferences:{preload:"D:\\Develop\\2026\\Telegramm autoposting\\Telegram-autoposting\\test-support\\.ui-check\\preload.cjs",contextIsolation:true,sandbox:true}});try{
await win.loadFile("D:\\Develop\\2026\\Telegramm autoposting\\Telegram-autoposting\\desktop\\index.html");await new Promise(r=>setTimeout(r,400));
await win.webContents.executeJavaScript('document.querySelector('[data-page="scheduled"]').click()');await new Promise(r=>setTimeout(r,100));
assert.equal(await win.webContents.executeJavaScript('document.getElementById("scheduled-total").textContent'),'1 из 1');
fs.writeFileSync("D:\\Develop\\2026\\Telegramm autoposting\\Telegram-autoposting\\test-support\\.ui-check\\scheduled.png",(await win.webContents.capturePage()).toPNG());
await win.webContents.executeJavaScript('document.querySelector("#scheduled-queue-list .queue-media-tile").click()');await new Promise(r=>setTimeout(r,100));
assert.equal(await win.webContents.executeJavaScript('!document.getElementById("image-viewer").hidden && document.getElementById("video-player").hidden'),true);
fs.writeFileSync("D:\\Develop\\2026\\Telegramm autoposting\\Telegram-autoposting\\test-support\\.ui-check\\photo.png",(await win.webContents.capturePage()).toPNG());
await win.webContents.executeJavaScript('document.getElementById("video-close").click();document.querySelectorAll("#scheduled-queue-list .queue-media-tile")[1].click()');await new Promise(r=>setTimeout(r,100));
assert.equal(await win.webContents.executeJavaScript('!document.getElementById("video-player").hidden && document.getElementById("image-viewer").hidden && document.getElementById("video-player").controls'),true);
console.log('Desktop UI check passed: scheduled page, photo modal, video controls.');app.exit(0);
}catch(e){console.error(e);app.exit(1);}});
