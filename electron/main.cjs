const { app, BrowserWindow, ipcMain, screen, shell } = require("electron");
const path = require("node:path");

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const launchProfile = String(process.env.SUGAR_GLIDERS_PROFILE || "").trim();
const profileSlot = Number(process.env.SUGAR_GLIDERS_PROFILE_SLOT || (launchProfile.endsWith("2") ? 2 : 1));

if (launchProfile) {
  const safeProfile = launchProfile.replace(/[^a-z0-9_-]/gi, "-").toLowerCase();
  app.setPath("userData", path.join(app.getPath("appData"), `sugar-gliders-auth-${safeProfile}`));
}

function createWindow() {
  const workArea = screen.getPrimaryDisplay().workArea;
  const isProfileWindow = Boolean(launchProfile);
  const profileWidth = Math.max(760, Math.min(980, Math.floor(workArea.width / 2) - 28));
  const profileHeight = Math.max(620, workArea.height - 80);
  const profileX = Math.min(workArea.x + 18 + (profileSlot - 1) * (profileWidth + 14), workArea.x + workArea.width - profileWidth - 18);
  const profileY = workArea.y + 28;

  const window = new BrowserWindow({
    width: isProfileWindow ? profileWidth : 1240,
    height: isProfileWindow ? profileHeight : 820,
    minWidth: isProfileWindow ? 740 : 920,
    minHeight: 620,
    x: isProfileWindow ? profileX : undefined,
    y: isProfileWindow ? profileY : undefined,
    title: launchProfile ? `Sugar Gliders - ${launchProfile}` : "Sugar Gliders",
    icon: path.join(__dirname, "..", "src", "assets", "logo.png"),
    backgroundColor: "#f6f7f9",
    show: false,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  window.setMenu(null);
  window.setAutoHideMenuBar(true);

  window.once("ready-to-show", () => {
    window.show();
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  if (isDev) {
    window.loadURL(process.env.VITE_DEV_SERVER_URL);
    if (process.env.ELECTRON_OPEN_DEVTOOLS === "1") {
      window.webContents.openDevTools({ mode: "detach" });
    }
    return;
  }

  window.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

app.whenReady().then(() => {
  ipcMain.handle("app:get-platform", () => process.platform);
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
