/**
 * Toxicity Checker Utilities
 * Pre-checks messages for toxicity before sending
 */

export interface ToxicityCheckResult {
  isToxic: boolean;
  score: number;
  severity: 'safe' | 'low' | 'medium' | 'high';
  type: string | null;
  warning: string | null;
}

/**
 * Check if a message is toxic using the backend ML API
 * @param text - Message text to analyze
 * @param backendUrl - Backend URL
 * @param token - Auth token
 * @returns ToxicityCheckResult with analysis details
 */
export async function checkMessageToxicity(
  text: string,
  backendUrl: string,
  token?: string
): Promise<ToxicityCheckResult> {
  try {
    const response = await fetch(`${backendUrl}/api/messages/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ text }),
    });

    if (!response.ok) {
      console.warn('Toxicity check failed:', response.statusText);
      return {
        isToxic: false,
        score: 0,
        severity: 'safe',
        type: null,
        warning: null,
      };
    }

    const result = await response.json();
    const analysis = result.data?.analysis || {};
    
    const isToxic = analysis.is_abusive || false;
    const score = analysis.abuse_score || 0;
    const severity = analysis.severity || 'safe';
    const type = analysis.abuse_type || null;
    
    let warning = null;
    if (isToxic) {
      switch (severity) {
        case 'high':
          warning = `⚠️ This message contains highly toxic content (${type || 'offensive language'})`;
          break;
        case 'medium':
          warning = `⚠️ This message may be inappropriate (${type || 'potentially harmful'})`;
          break;
        case 'low':
          warning = `ℹ️ This message might be considered mildly inappropriate`;
          break;
        default:
          warning = 'This message may be harmful';
      }
    }
    
    return {
      isToxic,
      score,
      severity,
      type,
      warning,
    };
  } catch (error) {
    console.error('Error checking toxicity:', error);
    return {
      isToxic: false,
      score: 0,
      severity: 'safe',
      type: null,
      warning: null,
    };
  }
}

/**
 * Get warning message class based on severity
 */
export function getToxicityWarningClass(severity: string): string {
  switch (severity) {
    case 'high':
      return 'border-red-500 bg-red-500/10 text-red-700 dark:text-red-400';
    case 'medium':
      return 'border-orange-500 bg-orange-500/10 text-orange-700 dark:text-orange-400';
    case 'low':
      return 'border-yellow-500 bg-yellow-500/10 text-yellow-700 dark:text-yellow-400';
    default:
      return 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-400';
  }
}

/**
 * Get color class for message bubble based on toxicity
 */
export function getMessageBubbleClass(
  isSender: boolean,
  isToxic: boolean,
  severity?: string
): string {
  if (!isToxic) {
    return isSender
      ? 'bg-primary text-primary-foreground rounded-br-none'
      : 'bg-secondary text-secondary-foreground rounded-bl-none';
  }

  // Apply warning/toxic styling
  const borderClass = severity === 'high'
    ? 'border-2 border-red-500 bg-red-500/5'
    : severity === 'medium'
      ? 'border-2 border-orange-500 bg-orange-500/5'
      : 'border-2 border-yellow-500 bg-yellow-500/5';

  return `${borderClass} ${isSender ? 'rounded-br-none' : 'rounded-bl-none'}`;
}

/**
 * Format toxicity details for display
 */
export function formatToxicityDetails(
  isAbusive: boolean,
  score: number,
  severity: string,
  type: string | null
): string {
  if (!isAbusive) return '';
  
  const parts = [];
  if (type) parts.push(type);
  parts.push(`(${(score * 100).toFixed(0)}%)`);
  
  return parts.join(' ');
}
