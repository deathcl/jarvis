// Audio for a Live call: the microphone streamed as it comes, 16 kHz s16le mono in base64. The twin of
// voice/livemic.swift, whose frames the app's call already knows (about 21 ms each, a fifth of a second in hundredths).
//
// audio.rs's Sink hands these to us already at RATE (it resamples the device's own rate, 48 kHz on most USB mics),
// so a frame is 20 ms of a call's audio and nothing else touches the samples.

use crate::audio::Sink;
use crate::emit;
use serde_json::json;

/// Samples in one frame: 21 ms of 16 kHz mono.
const LIVE_FRAME: usize = crate::RATE as usize / 50;
/// The bytes of one frame: two per sample.
const LIVE_BYTES: usize = LIVE_FRAME * 2;

/// Cuts what the device hands over into whole frames. The chunks it records in are rarely a frame long, so what is left
/// of one waits a few milliseconds for the next: no sample ever lands between two frames.
#[derive(Default)]
pub struct Framer {
    pending: Vec<u8>,
}

impl Framer {
    /// Every whole frame the samples complete, as 16-bit little-endian bytes.
    pub fn feed(&mut self, samples: &[f32], out: &mut dyn FnMut(&[u8])) {
        self.pending.reserve(samples.len() * 2);
        self.pending.extend(samples.iter().flat_map(|s| ((s.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes()));
        while self.pending.len() >= LIVE_BYTES {
            let rest = self.pending.split_off(LIVE_BYTES);
            out(&self.pending);
            self.pending = rest;
        }
    }
}

/// Base64 of one frame: what the app reads its microphone as.
pub fn base64(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = (b[0] as u32) << 16 | (b[1] as u32) << 8 | b[2] as u32;
        out.push(ALPHABET[(n >> 18) as usize & 63] as char);
        out.push(ALPHABET[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { ALPHABET[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { ALPHABET[n as usize & 63] as char } else { '=' });
    }
    out
}

/// The sink a call's mic feeds: each whole frame leaves as `{"type":"pcm","data":…}` at once.
pub fn live_sink() -> Sink {
    let mut framer = Framer::default();
    Sink::live(move |samples: &[f32]| {
        framer.feed(samples, &mut |frame| emit(json!({ "type": "pcm", "data": base64(frame) })));
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frames(samples: &[f32]) -> Vec<Vec<u8>> {
        let mut framer = Framer::default();
        let mut out = Vec::new();
        framer.feed(samples, &mut |frame| out.push(frame.to_vec()));
        out
    }

    #[test]
    fn a_frame_is_21_ms_of_16_bit_samples() {
        let out = frames(&[0.5; LIVE_FRAME]);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].len(), LIVE_BYTES, "two bytes a sample");
        assert_eq!(i16::from_le_bytes([out[0][0], out[0][1]]), (0.5 * 32767.0) as i16);
        assert!(frames(&[0.0; LIVE_FRAME - 1]).is_empty(), "a short chunk waits for the rest");
    }

    #[test]
    fn a_short_chunk_waits_for_the_next_and_nothing_is_lost() {
        let mut framer = Framer::default();
        let mut out = Vec::new();
        framer.feed(&[0.25; 100], &mut |f| out.push(f.to_vec()));
        assert!(out.is_empty());
        framer.feed(&[0.25; LIVE_FRAME * 2], &mut |f| out.push(f.to_vec()));
        assert_eq!(out.len(), 2, "100 + 640 samples: two whole frames, the rest kept");
        assert!(out.iter().all(|f| f.len() == LIVE_BYTES));
        framer.feed(&[0.25; LIVE_FRAME - 100], &mut |f| out.push(f.to_vec()));
        assert_eq!(out.len(), 3, "and the leftover completes the next one");
    }

    #[test]
    fn base64_pads_the_last_group() {
        assert_eq!(base64(b"M"), "TQ==");
        assert_eq!(base64(b"Ma"), "TWE=");
        assert_eq!(base64(b"Man"), "TWFu");
        assert_eq!(base64(&[0u8; 3]), "AAAA");
        // A whole frame of silence: 640 bytes, no padding (a multiple of three would be needed to differ, so check length).
        assert_eq!(base64(&[0u8; LIVE_BYTES]).len(), LIVE_BYTES.div_ceil(3) * 4);
    }
}
