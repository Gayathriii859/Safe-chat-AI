import React, { useState, useRef } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Alert, AlertDescription } from './ui/alert';
import { Badge } from './ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { AlertCircle, CheckCircle, Upload, Send, FileText, AlertTriangle } from 'lucide-react';

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

interface AnalysisResult {
  success: boolean;
  text: string;
  analysis: {
    toxicity_score: number;
    normalized_score: number;
    primary_category: string;

  };
  context: string;
  recommendations?: string[];
  timestamp: string;
}

interface FileAnalysisResult {
  success: boolean;
  file_info: {
    name: string;
    size_kb: string;
    type: string;
  };
  analysis_summary: {
    total_items_analyzed: number;
    flagged_count: number;
    clean_count: number;
    flag_rate_percent: string;
    mode: string;
    threshold: number;
  };
  flagged_by_category: Record<string, number>;
  details: any[];
  total_details_available: number;
  risk_assessment: string;
  timestamp: string;
}

const ContentAnalyzer: React.FC = () => {
  const [mode, setMode] = useState<'strict' | 'moderate' | 'lenient'>('moderate');
  const [textInput, setTextInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [textResult, setTextResult] = useState<AnalysisResult | null>(null);
  const [fileResult, setFileResult] = useState<FileAnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const modeDescriptions = {
    strict: 'Maximum protection (45% threshold) - Best for identifying subtle violations',
    moderate: 'Balanced detection (55% threshold) - Default for professional environments',
    lenient: 'Reduces false positives (70% threshold) - For casual public communication',
  };

  const analyzeText = async () => {
    if (!textInput.trim()) {
      setError('Please enter text to analyze');
      return;
    }

    setLoading(true);
    setError(null);
    
    try {
      const response = await fetch(`${BACKEND_URL}/api/analyze/content`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          text: textInput, 
          mode,
          context: 'content_page'
        }),
      });

      if (!response.ok) throw new Error('Analysis failed');
      const data = await response.json();
      setTextResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const getRiskColor = (level: string) => {
    switch (level) {
      case 'CRITICAL': return 'bg-red-600';
      case 'HIGH': return 'bg-orange-600';
      case 'MEDIUM': return 'bg-yellow-600';
      case 'LOW': return 'bg-blue-600';
      default: return 'bg-green-600';
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 p-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-white mb-2">Content Analyzer</h1>
          <p className="text-gray-300">Analyze text and files for toxic content with adjustable sensitivity</p>
        </div>

        {/* Mode Selection */}
        <Card className="mb-6 bg-slate-800 border-slate-700">
          <CardHeader>
            <CardTitle className="text-white">Analysis Mode</CardTitle>
            <CardDescription className="text-gray-400">
              Choose sensitivity level for content detection
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['strict', 'moderate', 'lenient'] as const).map(m => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`p-4 rounded-lg border-2 transition-colors text-left ${
                    mode === m
                      ? 'border-blue-500 bg-blue-900 text-blue-100'
                      : 'border-gray-600 bg-slate-700 text-gray-300 hover:border-gray-500'
                  }`}
                >
                  <div className="font-semibold capitalize">{m}</div>
                  <div className="text-sm mt-1 opacity-90">{modeDescriptions[m]}</div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Content Analysis */}
        <div className="space-y-4">
          <Card className="bg-slate-800 border-slate-700">
            <CardHeader>
              <CardTitle className="text-white">Analyze Text Content</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <textarea
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Enter text to analyze (max 10,000 characters)..."
                className="w-full h-32 p-3 bg-slate-700 text-white border border-slate-600 rounded-lg focus:border-blue-500 focus:outline-none resize-none"
                maxLength={10000}
              />
              <div className="text-sm text-gray-400">
                {textInput.length} / 10,000 characters
              </div>
              <Button
                onClick={analyzeText}
                disabled={loading || !textInput.trim()}
                className="w-full bg-blue-600 hover:bg-blue-700"
              >
                <Send className="mr-2 h-4 w-4" />
                {loading ? 'Analyzing...' : 'Analyze Text'}
              </Button>
            </CardContent>
          </Card>

          {/* Text Analysis Results */}
          {textResult && (
            <Card className="mt-6 bg-slate-800 border-slate-700">
              <CardHeader>
                <CardTitle className="text-white flex items-center justify-between">
                  <span>Analysis Results</span>
                  {textResult.detection.flagged ? (
                    <Badge className="bg-red-600">Flagged</Badge>
                  ) : (
                    <Badge className="bg-green-600">Clean</Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Risk Level */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-gray-300">Risk Level</span>
                    <Badge className={getRiskColor(textResult.detection.risk_level)}>
                      {textResult.detection.risk_level}
                    </Badge>
                  </div>
                </div>

                {/* Score and Category */}
                <div className="grid grid-cols-1 md:grid-cols-1 gap-4">
                  <div className="bg-slate-700 p-4 rounded-lg">
                    <div className="text-sm text-gray-400">Category</div>
                    <div className="text-lg font-semibold text-white capitalize">
                      {(textResult.analysis.primary_category || 'unknown').replace(/_/g, ' ')}
                    </div>
                  </div>
                </div>

                {/* Recommendations */}
                {textResult.recommendations && textResult.recommendations.length > 0 && (
                  <Alert className="bg-blue-900 border-blue-700">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription className="text-blue-100 ml-2">
                      <div className="font-semibold mb-2">Recommendations:</div>
                      <ul className="list-disc list-inside space-y-1">
                        {textResult.recommendations.map((rec, i) => (
                          <li key={i} className="text-sm">{rec}</li>
                        ))}
                      </ul>
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Error Display */}
        {error && (
          <Alert className="mt-6 bg-red-900 border-red-700">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="text-red-100 ml-2">
              {error}
            </AlertDescription>
          </Alert>
        )}
      </div>
    </div>
  );
};

export default ContentAnalyzer;
