import type React from 'react';

declare global {
  namespace JSX {
    interface IntrinsicElements {
      'vapi-widget': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        'assistant-id'?: string;
        'assistant-overrides'?: string;
        'assistant'?: string;
        'public-key'?: string;
        'mode'?: 'voice' | 'chat';
        'theme'?: 'light' | 'dark';
        'position'?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
        'size'?: 'tiny' | 'compact' | 'full';
        'radius'?: 'none' | 'small' | 'medium' | 'large';
        'base-color'?: string;
        'accent-color'?: string;
        'button-base-color'?: string;
        'button-accent-color'?: string;
        'main-label'?: string;
        'start-button-text'?: string;
        'end-button-text'?: string;
        'empty-chat-message'?: string;
        'empty-voice-message'?: string;
        'show-transcript'?: 'true' | 'false';
        'require-consent'?: 'true' | 'false';
        'terms-content'?: string;
        'local-storage-key'?: string;
      };
    }
  }
}

export {};
