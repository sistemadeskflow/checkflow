import os from "os";
import type { NextConfig } from "next";

/**
 * Acesso de outro PC da rede (http://NOME-DA-MAQUINA:3010 ou http://IP:3010): o `next dev`
 * bloqueia os recursos da página vindos de outro endereço. Libera o nome desta máquina e os
 * IPs dela na rede local (lidos na hora de subir, então seguem se o IP mudar).
 */
const enderecosDestaMaquina = [
  os.hostname(),
  os.hostname().toLowerCase(),
  ...Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i!.address),
];

const nextConfig: NextConfig = {
  allowedDevOrigins: [...new Set(enderecosDestaMaquina)],
};

export default nextConfig;
