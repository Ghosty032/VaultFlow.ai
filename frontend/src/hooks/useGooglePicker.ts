'use client';

import { useState, useEffect } from 'react';

const GOOGLE_API_URL = 'https://apis.google.com/js/api.js';
const G_AUTH_URL = 'https://accounts.google.com/gsi/client';

interface UseGooglePickerProps {
  apiKey: string;
  clientId: string;
  onSelect: (fileId: string, accessToken: string, fileName: string) => void;
}

export function useGooglePicker({ apiKey, clientId, onSelect }: UseGooglePickerProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  useEffect(() => {
    // Load Google API scripts
    const loadScripts = async () => {
      const scriptApi = document.createElement('script');
      scriptApi.src = GOOGLE_API_URL;
      scriptApi.async = true;
      scriptApi.defer = true;
      document.body.appendChild(scriptApi);

      const scriptGsi = document.createElement('script');
      scriptGsi.src = G_AUTH_URL;
      scriptGsi.async = true;
      scriptGsi.defer = true;
      document.body.appendChild(scriptGsi);

      scriptApi.onload = () => setIsLoaded(true);
    };

    loadScripts();
  }, []);

  const handleOpenPicker = () => {
    if (!accessToken) {
      // 1. Get OAuth token using Google Identity Services
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'https://www.googleapis.com/auth/drive.readonly',
        callback: (response) => {
          if (response.error !== undefined) {
            throw response;
          }
          setAccessToken(response.access_token);
          createPicker(response.access_token);
        },
      });
      client.requestAccessToken();
    } else {
      createPicker(accessToken);
    }
  };

  const createPicker = (token: string) => {
    // 2. Load the picker library
    gapi.load('picker', () => {
      const view = new google.picker.View(google.picker.ViewId.DOCS);
      // Restrict to common study formats
      view.setMimeTypes('application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/markdown,text/plain');

      const picker = new google.picker.PickerBuilder()
        .enableFeature(google.picker.Feature.NAV_HIDDEN)
        .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
        .setAppId(clientId)
        .setOAuthToken(token)
        .addView(view)
        .setDeveloperKey(apiKey)
        .setCallback((data) => {
          if (data.action === google.picker.Action.PICKED) {
            const doc = data.docs[0];
            onSelect(doc.id, token, doc.name);
          }
        })
        .build();
      picker.setVisible(true);
    });
  };

  return { isLoaded, openPicker: handleOpenPicker };
}

// Minimal types for the parts of the Google APIs used above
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
