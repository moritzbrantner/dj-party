// Two short tracks synthesised in the browser so a visitor can mix without own files.
// Nothing is sampled or downloaded: every sound is a sine, a triangle or seeded noise.

const SAMPLE_RATE = 44_100;
const BEATS_PER_BAR = 4;
const PEAK = 0.8;

type DemoSong = {
  name: string;
  bpm: number;
  bars: number;
  chords: readonly (readonly number[])[];
  bassSteps: readonly number[];
  arpSteps: readonly number[];
};

// The tempo analysis works in steps of about 2.5 BPM. Both songs sit exactly on a step
// at the usual 48 kHz, so matching them by the shown BPM really keeps them together.
const DEMO_SONGS:Record<"a" | "b", DemoSong> = {
  a: {
    name: "Demo track 1.wav",
    bpm: 5_625 / 46,
    bars: 48,
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [48, 55, 64],
      [55, 59, 62],
    ],
    bassSteps: [2, 6, 10, 14],
    arpSteps: [0, 3, 6, 10, 12],
  },
  b: {
    name: "Demo track 2.wav",
    bpm: 125,
    bars: 48,
    chords: [
      [57, 60, 64],
      [57, 60, 64],
      [52, 55, 59],
      [53, 57, 60],
    ],
    bassSteps: [2, 3, 6, 10, 11, 14],
    arpSteps: [0, 2, 5, 8, 11, 14],
  },
};

export function createDemoTrack(deckId: "a" | "b"): File {
  const song = DEMO_SONGS[deckId];
  // A fixed date keeps the generated file identical on every visit.
  return new File([encodeWav(renderSong(song), SAMPLE_RATE)], song.name, { type: "audio/wav", lastModified: 0 });
}

function renderSong(song: DemoSong): Float32Array {
  const beatSamples = (SAMPLE_RATE * 60) / song.bpm;
  const stepSamples = beatSamples / 4;
  const output = new Float32Array(Math.ceil(song.bars * BEATS_PER_BAR * beatSamples));
  const kick = renderKick();
  const hat = renderNoise(0.05, 60, 0.22);
  const clap = renderNoise(0.16, 24, 0.34);

  for (let bar = 0; bar < song.bars; bar += 1) {
    const section = Math.floor(bar / 8);
    const barStart = bar * BEATS_PER_BAR * beatSamples;
    const chord = song.chords[bar % song.chords.length]!;
    const isBreak = section === 3 && bar % 8 < 4;
    const hasBass = section >= 1 && section <= 4 && !isBreak;
    const hasChords = section >= 2 && section <= 4;

    for (let beat = 0; beat < BEATS_PER_BAR; beat += 1) {
      const beatStart = barStart + beat * beatSamples;
      if (!isBreak) {
        mixInto(output, kick, beatStart, beat === 0 ? 1 : 0.88);
      }
      mixInto(output, hat, beatStart + beatSamples / 2, 1);
      if (section >= 1 && beat % 2 === 1) {
        mixInto(output, clap, beatStart, 1);
      }
    }

    if (hasBass) {
      for (const step of song.bassSteps) {
        addTone(output, barStart + step * stepSamples, stepSamples * 1.6, midiToHz(chord[0]! - 24), 0.34, 9);
      }
    }
    if (hasChords) {
      for (const note of chord) {
        addTone(output, barStart, beatSamples * 3.5, midiToHz(note), 0.09, 1.4);
      }
      for (const [index, step] of song.arpSteps.entries()) {
        const note = chord[index % chord.length]! + 12;
        addTone(output, barStart + step * stepSamples, stepSamples * 2.5, midiToHz(note), 0.11, 11);
      }
    }
  }

  let peak = 0;
  for (const sample of output) {
    peak = Math.max(peak, Math.abs(sample));
  }
  for (let index = 0; index < output.length; index += 1) {
    output[index]! *= PEAK / peak;
  }
  return output;
}

function renderKick(): Float32Array {
  const samples = new Float32Array(Math.round(SAMPLE_RATE * 0.24));
  let phase = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / SAMPLE_RATE;
    phase += (2 * Math.PI * (48 + 110 * Math.exp(-time * 32))) / SAMPLE_RATE;
    samples[index] = Math.sin(phase) * Math.exp(-time * 13) * 0.9;
  }
  return samples;
}

function renderNoise(seconds: number, decay: number, level: number): Float32Array {
  const samples = new Float32Array(Math.round(SAMPLE_RATE * seconds));
  let seed = 0x2f6e2b1;
  let previous = 0;
  for (let index = 0; index < samples.length; index += 1) {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    const noise = seed / 0x8000_0000 - 1;
    samples[index] = (noise - previous) * 0.5 * Math.exp((-index / SAMPLE_RATE) * decay) * level;
    previous = noise;
  }
  return samples;
}

function addTone(output: Float32Array, start: number, length: number, hz: number, level: number, decay: number) {
  const first = Math.round(start);
  const count = Math.min(Math.round(length), output.length - first);
  for (let index = 0; index < count; index += 1) {
    const time = index / SAMPLE_RATE;
    const attack = Math.min(1, time / 0.004);
    const release = Math.min(1, (count - index) / 400);
    const triangle = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * hz * time));
    output[first + index]! += triangle * attack * release * Math.exp(-time * decay) * level;
  }
}

function mixInto(output: Float32Array, samples: Float32Array, start: number, level: number) {
  const first = Math.round(start);
  const count = Math.min(samples.length, output.length - first);
  for (let index = 0; index < count; index += 1) {
    output[first + index]! += samples[index]! * level;
  }
}

function midiToHz(note: number) {
  return 440 * 2 ** ((note - 69) / 12);
}

function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const headerBytes = 44;
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(headerBytes + dataBytes);
  const view = new DataView(buffer);
  writeText(view, 0, "RIFF");
  view.setUint32(4, headerBytes - 8 + dataBytes, true);
  writeText(view, 8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(view, 36, "data");
  view.setUint32(40, dataBytes, true);
  for (let index = 0; index < samples.length; index += 1) {
    view.setInt16(headerBytes + index * 2, Math.round(samples[index]! * 0x7fff), true);
  }
  return buffer;
}

function writeText(view: DataView, offset: number, text: string) {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
}
