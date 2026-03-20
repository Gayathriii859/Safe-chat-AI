import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, Volume2, VolumeX } from 'lucide-react';
import { Button } from './ui/button';

interface AudioPlayerProps {
  src: string;
  duration?: number;
  waveform?: string;
  fileName?: string;
}

export default function AudioPlayer({ src, duration = 0, waveform, fileName }: AudioPlayerProps): JSX.Element {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Define formatTime early to avoid hoisting issues
  const formatTime = (seconds: number): string => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const totalDuration = duration || 0;
  const formattedCurrent = formatTime(currentTime);
  const formattedTotal = formatTime(totalDuration);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => setCurrentTime(audio.currentTime);
    const handleEnded = () => setIsPlaying(false);

    audio.addEventListener('timeupdate', updateTime);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('timeupdate', updateTime);
      audio.removeEventListener('ended', handleEnded);
    };
  }, []);

  const togglePlayPause = () => {
    if (!audioRef.current) return;

    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play().catch(() => {
        // Handle autoplay restrictions
      });
    }
    setIsPlaying(!isPlaying);
  };

  const toggleMute = () => {
    if (audioRef.current) {
      audioRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVolume = parseFloat(e.target.value);
    setVolume(newVolume);
    if (audioRef.current) {
      audioRef.current.volume = newVolume;
    }
  };

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!audioRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const percent = (e.clientX - rect.left) / rect.width;
    audioRef.current.currentTime = percent * totalDuration;
  };

  const progressPercent = totalDuration > 0 ? (currentTime / totalDuration) * 100 : 0;

  return (
    <div className="flex flex-col gap-2 w-full max-w-sm bg-accent/5 p-3 rounded-lg border border-border">
      <audio ref={audioRef} src={src} />

      {/* Player Controls */}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          className="h-9 w-9 p-0 flex-shrink-0"
          onClick={togglePlayPause}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4" />
          ) : (
            <Play className="w-4 h-4 ml-0.5" />
          )}
        </Button>

        {/* Progress Bar */}
        <div className="flex-1 flex flex-col gap-1 cursor-pointer" onClick={handleProgressClick}>
          <div className="h-1 bg-border rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-primary transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{formattedCurrent}</span>
            <span>{formattedTotal}</span>
          </div>
        </div>

        {/* Volume Control */}
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            onClick={toggleMute}
          >
            {isMuted ? (
              <VolumeX className="w-3 h-3" />
            ) : (
              <Volume2 className="w-3 h-3" />
            )}
          </Button>
        </div>
      </div>

      {/* Waveform Visualization (optional) */}
      {waveform && (
        <div className="h-8 flex items-center justify-center gap-0.5">
          {waveform.split(',').slice(0, 20).map((value, i) => (
            <div
              key={i}
              className="flex-1 bg-gradient-primary rounded-full"
              style={{
                height: `${Math.abs(parseFloat(value)) * 100}%`,
                minHeight: '2px',
                opacity: progressPercent > (i / 20) * 100 ? 1 : 0.5,
              }}
            />
          ))}
        </div>
      )}

      {/* File Name */}
      {fileName && (
        <div className="text-xs text-muted-foreground truncate">{fileName}</div>
      )}
    </div>
  );
}
