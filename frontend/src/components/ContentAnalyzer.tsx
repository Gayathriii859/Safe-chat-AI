import React, { useState, useRef } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Alert, AlertDescription } from './ui/alert';
import { Badge } from './ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { AlertCircle, CheckCircle, Upload, Send, FileText, AlertTriangle } from 'lucide-react';

interface AnalysisResult {
  success: boolean;
  text: string;
  analysis: {
    toxicity_score: number;
    normalized_score: number;
    primary_category: string;
    confidence: number;
    all_categories: Record<string, number>;
  };
  detection: {
    flagged: boolean;
    mode: string;
    threshold: number;
    risk_level: string;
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
    strict: 'Catches more potential issues (65% threshold) - Best for critical content',
    moderate: 'Balanced detection (70% threshold) - Default for general use',
    lenient: 'Reduces false positives (80% threshold) - For casual communication',
  };

  const analyzeText = async () => {
    if (!textInput.trim()) {
      setError('Please enter text to analyze');
      return;
    }

    setLoading(true);
    setError(null);
    
    try {
      const response = await fetch('/api/analyze/content', {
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

  const analyzeFile = async () => {
    if (!selectedFile) {
      setError('Please select a file to analyze');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('mode', mode);

      const response = await fetch('/api/analyze/file', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) throw new Error('File analysis failed');
      const data = await response.json();
      setFileResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File analysis failed');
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

        {/* Tabs for Text and File Analysis */}
        <Tabs defaultValue="text" className="space-y-4">
          <TabsList className="bg-slate-800 border-slate-700">
            <TabsTrigger value="text" className="text-gray-300 data-[state=active]:text-white">
              Text Analysis
            </TabsTrigger>
            <TabsTrigger value="file" className="text-gray-300 data-[state=active]:text-white">
              File Analysis
            </TabsTrigger>
          </TabsList>

          {/* Text Analysis Tab */}
          <TabsContent value="text">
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
                    <div className="w-full bg-slate-700 rounded-lg h-2">
                      <div
                        className={`h-2 rounded-lg transition-all ${
                          textResult.analysis.toxicity_score >= 0.8 ? 'bg-red-600' :
                          textResult.analysis.toxicity_score >= 0.6 ? 'bg-orange-600' :
                          textResult.analysis.toxicity_score >= 0.4 ? 'bg-yellow-600' :
                          'bg-green-600'
                        }`}
                        style={{ width: `${textResult.analysis.normalized_score}%` }}
                      />
                    </div>
                  </div>

                  {/* Scores */}
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                    <div className="bg-slate-700 p-4 rounded-lg">
                      <div className="text-sm text-gray-400">Toxicity Score</div>
                      <div className="text-2xl font-bold text-white">
                        {textResult.analysis.normalized_score.toFixed(0)}%
                      </div>
                    </div>
                    <div className="bg-slate-700 p-4 rounded-lg">
                      <div className="text-sm text-gray-400">Category</div>
                      <div className="text-lg font-semibold text-white capitalize">
                        {textResult.analysis.primary_category.replace(/_/g, ' ')}
                      </div>
                    </div>
                    <div className="bg-slate-700 p-4 rounded-lg">
                      <div className="text-sm text-gray-400">Confidence</div>
                      <div className="text-2xl font-bold text-white">
                        {(textResult.analysis.confidence * 100).toFixed(0)}%
                      </div>
                    </div>
                  </div>

                  {/* All Categories */}
                  <div>
                    <h3 className="text-white font-semibold mb-3">Category Scores</h3>
                    <div className="space-y-2">
                      {Object.entries(textResult.analysis.all_categories).map(([cat, score]) => (
                        <div key={cat} className="flex items-center justify-between bg-slate-700 p-3 rounded-lg">
                          <span className="text-gray-300 capitalize">{cat.replace(/_/g, ' ')}</span>
                          <div className="flex items-center gap-2">
                            <div className="w-24 bg-slate-600 rounded h-2">
                              <div
                                className="h-2 rounded bg-blue-500"
                                style={{ width: `${score * 100}%` }}
                              />
                            </div>
                            <span className="text-white font-mono text-sm">{(score * 100).toFixed(0)}%</span>
                          </div>
                        </div>
                      ))}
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
          </TabsContent>

          {/* File Analysis Tab */}
          <TabsContent value="file">
            <Card className="bg-slate-800 border-slate-700">
              <CardHeader>
                <CardTitle className="text-white">Analyze File Content</CardTitle>
                <CardDescription className="text-gray-400">
                  Supported formats: TXT, CSV, JSON (max 10MB)
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-600 rounded-lg p-8 text-center cursor-pointer hover:border-blue-500 transition-colors"
                >
                  <FileText className="h-12 w-12 mx-auto mb-3 text-gray-400" />
                  <p className="text-gray-300 font-medium">
                    {selectedFile ? selectedFile.name : 'Click to upload file'}
                  </p>
                  <p className="text-sm text-gray-500 mt-1">
                    or drag and drop (TXT, CSV, JSON)
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.csv,.json"
                  onChange={(e) => setSelectedFile(e.files?.[0] || null)}
                  className="hidden"
                />
                <Button
                  onClick={analyzeFile}
                  disabled={loading || !selectedFile}
                  className="w-full bg-blue-600 hover:bg-blue-700"
                >
                  <Upload className="mr-2 h-4 w-4" />
                  {loading ? 'Analyzing...' : 'Analyze File'}
                </Button>
              </CardContent>
            </Card>

            {/* File Analysis Results */}
            {fileResult && (
              <Card className="mt-6 bg-slate-800 border-slate-700">
                <CardHeader>
                  <CardTitle className="text-white">File Analysis Results</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* File Info */}
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-slate-700 p-4 rounded-lg">
                      <div className="text-sm text-gray-400">File</div>
                      <div className="font-mono text-white text-sm truncate">
                        {fileResult.file_info.name}
                      </div>
                    </div>
                    <div className="bg-slate-700 p-4 rounded-lg">
                      <div className="text-sm text-gray-400">Size</div>
                      <div className="text-white font-semibold">{fileResult.file_info.size_kb} KB</div>
                    </div>
                    <div className="bg-slate-700 p-4 rounded-lg">
                      <div className="text-sm text-gray-400">Type</div>
                      <div className="text-white font-semibold">{fileResult.file_info.type}</div>
                    </div>
                  </div>

                  {/* Risk Assessment */}
                  <Alert className={
                    fileResult.risk_assessment.startsWith('HIGH') ? 'bg-red-900 border-red-700' :
                    fileResult.risk_assessment.startsWith('MEDIUM') ? 'bg-yellow-900 border-yellow-700' :
                    fileResult.risk_assessment.startsWith('LOW') ? 'bg-blue-900 border-blue-700' :
                    'bg-green-900 border-green-700'
                  }>
                    {fileResult.risk_assessment.startsWith('HIGH') ? <AlertTriangle className="h-4 w-4" /> :
                     fileResult.risk_assessment.startsWith('SAFE') ? <CheckCircle className="h-4 w-4" /> :
                     <AlertCircle className="h-4 w-4" />}
                    <AlertDescription className="ml-2">
                      {fileResult.risk_assessment}
                    </AlertDescription>
                  </Alert>

                  {/* Summary Stats */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-slate-700 p-4 rounded-lg">
                      <div className="text-sm text-gray-400">Total Analyzed</div>
                      <div className="text-2xl font-bold text-white">
                        {fileResult.analysis_summary.total_items_analyzed}
                      </div>
                    </div>
                    <div className="bg-red-900 p-4 rounded-lg">
                      <div className="text-sm text-red-300">Flagged</div>
                      <div className="text-2xl font-bold text-white">
                        {fileResult.analysis_summary.flagged_count}
                      </div>
                    </div>
                    <div className="bg-green-900 p-4 rounded-lg">
                      <div className="text-sm text-green-300">Clean</div>
                      <div className="text-2xl font-bold text-white">
                        {fileResult.analysis_summary.clean_count}
                      </div>
                    </div>
                    <div className="bg-blue-900 p-4 rounded-lg">
                      <div className="text-sm text-blue-300">Flag Rate</div>
                      <div className="text-2xl font-bold text-white">
                        {fileResult.analysis_summary.flag_rate_percent}%
                      </div>
                    </div>
                  </div>

                  {/* Flagged by Category */}
                  {Object.keys(fileResult.flagged_by_category).length > 0 && (
                    <div>
                      <h3 className="text-white font-semibold mb-3">Flagged by Category</h3>
                      <div className="space-y-2">
                        {Object.entries(fileResult.flagged_by_category).map(([cat, count]) => (
                          <div key={cat} className="flex items-center justify-between bg-slate-700 p-3 rounded-lg">
                            <span className="text-gray-300 capitalize">{cat.replace(/_/g, ' ')}</span>
                            <Badge className="bg-red-600">{count}</Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Details Preview */}
                  {fileResult.details.length > 0 && (
                    <div>
                      <h3 className="text-white font-semibold mb-3">
                        Flagged Items Preview ({Math.min(10, fileResult.details.length)} of {fileResult.total_details_available})
                      </h3>
                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {fileResult.details.slice(0, 10).map((item, i) => (
                          <div key={i} className="bg-slate-700 p-3 rounded-lg text-sm">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-gray-300 capitalize">{item.category.replace(/_/g, ' ')}</span>
                              <Badge className={item.flagged ? 'bg-red-600' : 'bg-green-600'}>
                                {(item.toxicity_score * 100).toFixed(0)}%
                              </Badge>
                            </div>
                            <p className="text-gray-400 line-clamp-2">{item.text}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>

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
