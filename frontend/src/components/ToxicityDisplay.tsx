import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';

interface ToxicityDisplayProps {
  isAbusive: boolean;
  score: number;
  severity: 'safe' | 'low' | 'medium' | 'high';
  abuseType?: string;
  emotions?: Array<{ label: string; score: number }>;
  isSender: boolean; // True if current user is the sender
  messageContent?: string;
}

export default function ToxicityDisplay({
  isAbusive,
  score,
  severity,
  abuseType,
  emotions,
  isSender,
  messageContent,
}: ToxicityDisplayProps): JSX.Element | null {
  // Sender view: Only show warning, no score
  if (isSender) {
    if (!isAbusive) return null;

    return (
      <div className="mt-2 p-2 bg-yellow-500/10 border border-yellow-500/30 rounded-md flex gap-2">
        <AlertTriangle className="w-4 h-4 text-yellow-600 flex-shrink-0 mt-0.5" />
        <div className="text-xs text-yellow-800 dark:text-yellow-200">
          <div className="font-semibold">Content Alert</div>
          <div>Your message may contain sensitive language. Recipients will see it.</div>
        </div>
      </div>
    );
  }

  // Receiver view: Show full toxicity details
  if (!isAbusive) {
    return (
      <div className="mt-2 flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
        <CheckCircle2 className="w-3 h-3" />
        <span>Safe content</span>
      </div>
    );
  }

  const severityColors = {
    low: 'bg-blue-500/10 border-blue-500/30 text-blue-800 dark:text-blue-200',
    medium: 'bg-yellow-500/10 border-yellow-500/30 text-yellow-800 dark:text-yellow-200',
    high: 'bg-red-500/10 border-red-500/30 text-red-800 dark:text-red-200',
    safe: 'bg-green-500/10 border-green-500/30 text-green-800 dark:text-green-200',
  };

  const severityIcons = {
    low: <AlertCircle className="w-4 h-4" />,
    medium: <AlertTriangle className="w-4 h-4" />,
    high: <AlertTriangle className="w-4 h-4" />,
    safe: <CheckCircle2 className="w-4 h-4" />,
  };

  const colorClass = severityColors[severity];
  const icon = severityIcons[severity];

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className={`mt-2 p-3 border rounded-md space-y-2 cursor-help ${colorClass}`}>
            <div className="flex items-center gap-2">
              {icon}
              <div className="font-semibold capitalize text-sm">{severity} Toxicity</div>
              <div className="ml-auto font-bold text-sm">{Math.round(score * 100)}%</div>
            </div>

            {/* Toxicity Score Bar */}
            <div className="flex items-center gap-2">
              <div className="flex-1 h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                <div
                  className={`h-full ${
                    severity === 'high'
                      ? 'bg-red-500'
                      : severity === 'medium'
                        ? 'bg-yellow-500'
                        : severity === 'low'
                          ? 'bg-blue-500'
                          : 'bg-green-500'
                  }`}
                  style={{ width: `${score * 100}%` }}
                />
              </div>
            </div>

            {/* Abuse Type */}
            {abuseType && (
              <div className="text-xs">
                <span className="font-semibold">Category:</span> {abuseType}
              </div>
            )}

            {/* Emotions */}
            {emotions && emotions.length > 0 && (
              <div className="text-xs">
                <span className="font-semibold">Emotions Detected:</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {emotions.slice(0, 3).map((emotion, i) => (
                    <span key={i} className="bg-black/10 px-2 py-1 rounded">
                      {emotion.label} ({Math.round(emotion.score * 100)}%)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs">
          <p className="text-xs">
            This message has been analyzed and contains language that may be harmful or inappropriate.
            The moderation system highlighted this for your awareness.
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
