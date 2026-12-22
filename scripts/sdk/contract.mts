// SPDX-License-Identifier: Apache-2.0
export type PluginJob = {
  jobId:string
  operation?:string
  version?:string
  config:Record<string,string|number>
  inputs:Record<string,string|number|boolean|null>
}
export type PluginAcquireResponse = { jobs:PluginJob[] }
export type PluginCompletion = { port:string; writes:Record<string,string|number> }
