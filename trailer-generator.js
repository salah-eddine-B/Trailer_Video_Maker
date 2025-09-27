const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs');

const inputVideo = 'Benny Adam.mp4';       // Your full-length video
const outputTrailer = 'trailer.mp4';  // Output trailer
const clipLength = 7;                 // Seconds per clip
const numClips = 5;                   // Total clips to extract

// Get video duration
function getVideoDuration(videoPath) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) return reject(err);
      resolve(metadata.format.duration);
    });
  });
}

// Extract clip from video
function extractClip(input, startTime, duration, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg()
      .input(input)
      .inputOptions([
        `-ss ${startTime}`,
        '-analyzeduration 2147483647',
        '-probesize 2147483647'
      ])
      .duration(duration)
      .videoCodec('libx264')
      .audioCodec('aac')
      .audioChannels(2)
      .audioFrequency(44100)
      .outputOptions([
        '-preset fast',
        '-movflags faststart',
        '-ac 2',
        '-ar 44100'
      ])
      .output(outputPath)
      .on('end', () => resolve(outputPath))
      .on('error', (err, stdout, stderr) => {
        console.error(`ffmpeg error extracting clip at ${startTime}s:`, err.message);
        if (stderr) console.error('ffmpeg stderr:', stderr);
        reject(err);
      })
      .run();
  });
}

// Concatenate clips
function concatenateClips(clips, outputPath) {
  return new Promise((resolve, reject) => {
    const listFile = 'clips.txt';

    // Create a text file listing all clips
    const content = clips.map(path => `file '${path}'`).join('\n');
    fs.writeFileSync(listFile, content);

    ffmpeg()
      .input(listFile)
      .inputOptions('-f', 'concat', '-safe', '0')
      .outputOptions('-c', 'copy')
      .output(outputPath)
      .on('end', () => {
        fs.unlinkSync(listFile);
        clips.forEach(c => fs.unlinkSync(c)); // Cleanup
        resolve();
      })
      .on('error', reject)
      .run();
  });
}

// Main

(async () => {
  try {
    if (!fs.existsSync(inputVideo)) {
      throw new Error(`Input video file not found: ${inputVideo}`);
    }
    const duration = await getVideoDuration(inputVideo);
    console.log(`Video duration: ${duration}s`);
    const interval = Math.floor(duration / (numClips + 1));
    console.log(`Interval between clips: ${interval}s`);

    const clipPaths = [];

    for (let i = 1; i <= numClips; i++) {
      const start = interval * i;
      if (start + clipLength > duration) {
        console.warn(`Skipping clip ${i}: start (${start}) + clipLength (${clipLength}) > duration (${duration})`);
        continue;
      }
      const output = `clip_${i}.mp4`;
      if (fs.existsSync(output)) {
        fs.unlinkSync(output);
      }
      console.log(`Extracting clip ${i} at ${start}s (clipLength: ${clipLength}s)`);
      await extractClip(inputVideo, start, clipLength, output);
      clipPaths.push(output);
    }

    if (clipPaths.length === 0) {
      throw new Error('No valid clips to concatenate.');
    }

    console.log('Concatenating clips...');
    await concatenateClips(clipPaths, outputTrailer);

    console.log('✅ Trailer created:', outputTrailer);
  } catch (err) {
    console.error('❌ Error:', err.message);
    if (err.stack) console.error(err.stack);
  }
})();
