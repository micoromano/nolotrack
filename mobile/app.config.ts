import type { ConfigContext, ExpoConfig } from "expo/config";

// Estende app.json con i valori che dipendono da file/variabili locali:
// - GOOGLE_SERVICES_JSON: percorso di google-services.json (Firebase, push Android).
//   Su EAS: `eas env:create --type file --name GOOGLE_SERVICES_JSON` col file;
//   in locale: GOOGLE_SERVICES_JSON=./google-services.json npx expo run:android
// - EAS_PROJECT_ID: in alternativa a quello scritto da `eas init` in app.json
export default ({ config }: ConfigContext): ExpoConfig => {
  const projectId = process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId || undefined;
  const googleServices = process.env.GOOGLE_SERVICES_JSON || undefined;

  return {
    ...config,
    name: config.name ?? "NoloTrack Autista",
    slug: config.slug ?? "nolotrack-autista",
    android: {
      ...config.android,
      ...(googleServices ? { googleServicesFile: googleServices } : {}),
    },
    extra: {
      ...config.extra,
      eas: { ...config.extra?.eas, ...(projectId ? { projectId } : {}) },
    },
  };
};
