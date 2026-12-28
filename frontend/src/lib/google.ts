/**
 * Google browser scripts: loader plus minimal types for the parts we use.
 */
export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";
export const GOOGLE_IDENTITY_URL = "https://accounts.google.com/gsi/client";
export const GOOGLE_API_URL = "https://apis.google.com/js/api.js";

const scripts = new Map<string, Promise<void>>();

/** Load a script once, however many components ask for it. */
export function loadScript(src: string): Promise<void> {
  let promise = scripts.get(src);
  if (!promise) {
    promise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scripts.delete(src); // allow a retry
        reject(new Error(`Could not load ${src}`));
      };
      document.body.appendChild(script);
    });
    scripts.set(src, promise);
  }
  return promise;
}

interface TokenResponse {
  access_token: string;
  error?: string;
}

interface PickerResponse {
  action: string;
  docs: { id: string; name: string }[];
}

interface PickerView {
  setMimeTypes(mimeTypes: string): void;
}

interface PickerBuilder {
  enableFeature(feature: string): PickerBuilder;
  setAppId(appId: string): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  addView(view: PickerView): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setCallback(callback: (data: PickerResponse) => void): PickerBuilder;
  build(): { setVisible(visible: boolean): void };
}

declare global {
  const google: {
    accounts: {
      id: {
        initialize(config: {
          client_id: string;
          callback: (response: { credential: string }) => void;
        }): void;
        renderButton(parent: HTMLElement, options: Record<string, string>): void;
      };
      oauth2: {
        initTokenClient(config: {
          client_id: string;
          scope: string;
          callback: (response: TokenResponse) => void;
        }): { requestAccessToken(): void };
      };
    };
    picker: {
      View: new (viewId: string) => PickerView;
      ViewId: { DOCS: string };
      PickerBuilder: new () => PickerBuilder;
      Feature: { NAV_HIDDEN: string; MULTISELECT_ENABLED: string };
      Action: { PICKED: string };
    };
  };
  const gapi: { load(library: string, callback: () => void): void };
}
