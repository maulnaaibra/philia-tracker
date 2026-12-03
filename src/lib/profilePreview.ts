import { createContext, useContext } from 'react';

export interface ProfilePreviewTarget {
  handle?: string | null;
  name: string;
  avatarUrl?: string | null;
  frame?: string | null;
}

export interface ProfilePreviewContextValue {
  openProfile: (target: ProfilePreviewTarget) => void;
}

export const ProfilePreviewContext =
  createContext<ProfilePreviewContextValue | null>(null);

export function useProfilePreview(): ProfilePreviewContextValue | null {
  return useContext(ProfilePreviewContext);
}
