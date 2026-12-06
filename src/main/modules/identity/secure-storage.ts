// Separado de secrets.ts para poder ser testado sem o Electron.
// Allowlist: no Linux, `basic_text` e `unknown` significam que não há cofre de verdade.
const LINUX_SECRET_STORES = ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6']

export function hasSecureStorage(
  platform: NodeJS.Platform,
  encryptionAvailable: boolean,
  linuxBackend: string
): boolean {
  if (!encryptionAvailable) return false
  return platform !== 'linux' || LINUX_SECRET_STORES.includes(linuxBackend)
}
