// SPDX-License-Identifier: Apache-2.0
// Copy beside the existing mau-node/main.mts worker with the training-tools manifest.
import type { PluginJob, PluginCompletion } from '../../../../app/server/plugins/types.ts'

export function handle({ version, operation, config, inputs }: PluginJob): PluginCompletion {
  if (version !== '1.0.0') throw new Error('Unsupported version')
  switch (operation) {
    case 'checkCode': {
      const normalized = String(inputs.code ?? '').trim().toUpperCase()
      if (config.format !== 'digits' && config.format !== 'mixed') throw new Error('Unknown code format')
      const pattern = config.format === 'digits' ? /^[0-9]+$/ : /^[A-Z0-9]+$/
      return { port: pattern.test(normalized) ? 'valid' : 'invalid', writes: { normalized } }
    }
    case 'estimate': {
      const { sessions } = inputs
      const { price } = config
      if (typeof sessions !== 'number' || !Number.isSafeInteger(sessions) || sessions < 0 ||
          typeof price !== 'number' || !Number.isSafeInteger(price) || price < 0 ||
          !Number.isSafeInteger(sessions * price)) throw new Error('Invalid fee inputs')
      return { port: 'done', writes: { fee: sessions * price } }
    }
    default: throw new Error('Unknown operation')
  }
}
