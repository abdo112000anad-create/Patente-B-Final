// Keep the AdMob integration in the source tree for a future approved release,
// but opt this release out of every ad and UMP action.
export const ADS_ENABLED_FOR_THIS_RELEASE = false;

export function runAdsActionForRelease(action, disabledValue = null) {
  if (!ADS_ENABLED_FOR_THIS_RELEASE || typeof action !== 'function') {
    return Promise.resolve(disabledValue);
  }
  return Promise.resolve().then(action);
}
