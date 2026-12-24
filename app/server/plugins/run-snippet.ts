// SPDX-License-Identifier: Apache-2.0
// What the administrator runs to start a plugin's container. Pure; the secret is never written here, only a placeholder to paste over.
import type { PluginManifest, RunSnippetResult } from './types.ts'

export const SECRET_PLACE = '<dán khóa bí mật>'
const sh = (v: string): string => `'${String(v).replace(/'/g, `'\\''`)}'`

export function runSnippet({ manifest, clientId, gatewayUrl, tokenUrl }: { manifest: Pick<PluginManifest, 'runtime'> & { id?: string }; clientId: string; gatewayUrl: string; tokenUrl: string }): RunSnippetResult {
  const image = manifest.runtime?.image
  if (!image) return { docker: '', compose: '', note: `Tiện ích này chưa kèm ảnh container; hãy chạy theo hướng dẫn trong README của nó với các biến PLACETFLOW_URL, KEYCLOAK_TOKEN_URL, PLUGIN_CLIENT_ID, PLUGIN_CLIENT_SECRET.` }
  const env = { PLACETFLOW_URL: gatewayUrl, KEYCLOAK_TOKEN_URL: tokenUrl, PLUGIN_CLIENT_ID: clientId, PLUGIN_CLIENT_SECRET: SECRET_PLACE }
  const docker = [
    'docker run -d', `--name ${clientId}`, '--restart unless-stopped', '--read-only', '--cap-drop ALL', '--security-opt no-new-privileges:true',
    ...Object.entries(env).map(([k, v]) => `-e ${k}=${sh(v)}`), sh(image),
  ].join(' \\\n  ')
  // JSON strings are valid YAML scalars, so no value needs hand quoting.
  const compose = [
    'services:', `  ${clientId}:`, `    image: ${JSON.stringify(image)}`, '    restart: unless-stopped', '    read_only: true',
    '    cap_drop: [ALL]', '    security_opt: ["no-new-privileges:true"]', '    environment:',
    ...Object.entries(env).map(([k, v]) => `      ${k}: ${JSON.stringify(v)}`),
  ].join('\n')
  // PUBLIC_URL defaults to localhost, which a container reaches as itself.
  const local = /\/\/(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])([:/\s]|$)/.test(`${gatewayUrl} ${tokenUrl}`)
  return { docker, compose, note: local ? 'Địa chỉ localhost chỉ đúng khi tiện ích chạy trên cùng máy, không đúng trong container khác: hãy thay PLACETFLOW_URL và KEYCLOAK_TOKEN_URL bằng địa chỉ PlacetFlow mà container truy cập được.' : null }
}
