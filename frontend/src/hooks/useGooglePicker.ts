'use client';

import { useState, useEffect } from 'react';
import { GOOGLE_API_URL, GOOGLE_IDENTITY_URL, loadScript } from '@/lib/google';

interface UseGooglePickerProps {
  apiKey: string;
  clientId: string;
  onSelect: (fileId: string, accessToken: string, fileName: string) => void;
}

export function useGooglePicker({ apiKey, clientId, onSelect }: UseGooglePickerProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([loadScript(GOOGLE_API_URL), loadScript(GOOGLE_IDENTITY_URL)])
      .then(() => setIsLoaded(true))
      .catch((err) => console.error('Google Drive import unavailable:', err));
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
