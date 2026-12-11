import { createElement } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { colors, radius } from '../theme';

/** The numeric post id in a TikTok video link, e.g. .../@cook/video/7301234567890123456. */
export function tiktokVideoId(videoUrl: string): string | null {
  const m = /^https:\/\/(?:www\.)?tiktok\.com\/@[\w.-]+\/video\/(\d{8,25})(?:[/?#]|$)/.exec(
    videoUrl,
  );
  return m ? m[1]! : null;
}

/**
 * TikTok's official embed player (developers.tiktok.com/doc/embed-player). The video
 * plays from TikTok itself, with the creator's name and caption shown by TikTok; we
 * never download or re-host it.
 */
export function tiktokPlayerUrl(videoId: string): string {
  const params = new URLSearchParams({
    description: '1',
    music_info: '1',
    rel: '0',
    autoplay: '0',
  });
  return `https://www.tiktok.com/player/v1/${videoId}?${params.toString()}`;
}

export function TikTokEmbed({ videoUrl, title }: { videoUrl: string; title: string }) {
  const id = tiktokVideoId(videoUrl);
  if (!id) return null;
  const uri = tiktokPlayerUrl(id);
  return (
    <View style={styles.frame} testID="tiktok-embed">
      {Platform.OS === 'web' ? (
        createElement('iframe', {
          src: uri,
          title,
          allow: 'encrypted-media; fullscreen',
          style: { border: 0, width: '100%', height: '100%' },
        })
      ) : (
        <WebView
          source={{ uri }}
          accessibilityLabel={title}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction
          allowsFullscreenVideo
          // Taps on links inside the player open TikTok, not a page inside our app.
          setSupportMultipleWindows={false}
          style={styles.webview}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // TikTok videos are 9:16; the player adds its caption bar below.
  frame: {
    width: '100%',
    aspectRatio: 9 / 16,
    maxHeight: 620,
    alignSelf: 'center',
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.text,
  },
  webview: { flex: 1, backgroundColor: colors.text },
});
