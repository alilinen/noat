// One deferred entry avoids many tiny shared chunks on high-latency connections.
// Its modules are still precached, including panels never opened while online.
export { default as Calculator } from './Calculator.svelte';
export { default as DevicePreferences } from './DevicePreferences.svelte';
