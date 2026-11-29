/* Optional public endpoints. Keep both empty in local builds; never place secrets here. */
window.PATENTEB_CONFIG = Object.assign({
  videoManifestEndpoint: '',
  edgeTtsEndpoint: '',
  // Set only after the pinned Worker is deployed and its secrets/App Check are verified.
  legalAssistantProxyEndpoint: ''
}, window.PATENTEB_CONFIG || {});
