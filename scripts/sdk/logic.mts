// SPDX-License-Identifier: Apache-2.0
import type { PluginJob, PluginCompletion } from './contract.mts'

const day = 86_400_000
function date(value:unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Expected a date')
  const time = Date.parse(value+'T00:00:00Z')
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0,10) !== value) throw new Error('Invalid date')
  return time
}

export function handle({operation,version,inputs,config}:PluginJob):PluginCompletion {
  if (version !== '1.0.0') throw new Error('Unsupported version')
  if (operation === 'nextDate') {
    const interval = config.interval
    if (typeof interval !== 'number' || !Number.isInteger(interval) || interval < 1 || interval > 3650)
      throw new Error('Expected 1 to 3650 days')
    const next = new Date(date(inputs.lastDate)+interval*day)
    if (next.getUTCFullYear()>9999) throw new Error('Date out of range')
    return {port:'done',writes:{deadline:next.toISOString().slice(0,10)}}
  }
  if (operation === 'classify') {
    const remaining = (date(inputs.deadline)-date(inputs.asOf))/day
    return {port:remaining<=0?'due':'later',writes:{remaining}}
  }
  throw new Error('Unknown operation')
}
