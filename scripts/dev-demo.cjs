const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const children = [];
const isWindows = process.platform === "win32";
const electronCli = path.join(root, "node_modules", "electron", "cli.js");
const viteCli = path.join(root, "node_modules", "vite", "bin", "vite.js");

function run(label, command, args, env = {}) {
  const child = spawn(command, args, {
    cwd: root,
    env: {
      ...process.env,
      ...env
    },
    shell: false,
    stdio: ["ignore", "pipe", "pipe"]
  });

  child.stdout.on("data", (chunk) => process.stdout.write(`[${label}] ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`[${label}] ${chunk}`));
  child.on("exit", (code, signal) => {
    if (code !== 0 && signal !== "SIGTERM") {
      console.error(`[${label}] exited with ${code ?? signal}`);
    }
  });
  children.push(child);
  return child;
}

function waitForPort(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const tryConnect = () => {
      const socket = net.createConnection({ host, port }, () => {
        socket.end();
        resolve();
      });
      socket.on("error", () => {
        socket.destroy();
        if (Date.now() - startedAt > 30_000) {
          console.error(`Timed out waiting for ${host}:${port}`);
          cleanup(1);
          return;
        }
        setTimeout(tryConnect, 350);
      });
    };
    tryConnect();
  });
}

function isPortOpen(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port }, () => {
      socket.end();
      resolve(true);
    });
    socket.setTimeout(750);
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

function cleanup(code = 0) {
  for (const child of children.reverse()) {
    if (!child.killed) {
      child.kill();
    }
  }
  process.exit(code);
}

process.on("SIGINT", () => cleanup(0));
process.on("SIGTERM", () => cleanup(0));
process.on("exit", () => {
  for (const child of children) {
    if (!child.killed) {
      child.kill();
    }
  }
});

async function main() {
  if (await isPortOpen(4100)) {
    console.log("[server] Reusing existing server on 127.0.0.1:4100.");
  } else {
    run("server", process.execPath, [path.join(root, "server", "auth-server.cjs")]);
  }

  if (await isPortOpen(5173)) {
    console.log("[vite] Reusing existing Vite server on 127.0.0.1:5173.");
  } else {
    run("vite", process.execPath, [viteCli, "--host", "127.0.0.1"]);
  }

  await waitForPort(4100);
  await waitForPort(5173);

  const baseEnv = {
    VITE_DEV_SERVER_URL: "http://127.0.0.1:5173"
  };
  run("demo1", process.execPath, [electronCli, "."], {
    ...baseEnv,
    SUGAR_GLIDERS_PROFILE: "demo1",
    SUGAR_GLIDERS_PROFILE_SLOT: "1"
  });
  run("demo2", process.execPath, [electronCli, "."], {
    ...baseEnv,
    SUGAR_GLIDERS_PROFILE: "demo2",
    SUGAR_GLIDERS_PROFILE_SLOT: "2"
  });

  console.log("[demo] Two isolated Sugar Gliders windows are launching.");
  console.log("[demo] Close this terminal to stop the server, Vite, and both demo windows.");
}

main().catch((error) => {
  console.error(error);
  cleanup(1);
});
