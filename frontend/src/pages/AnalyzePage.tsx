import { useEffect, useState } from 'react';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { AlertCircle, Upload, Send, Download, History, ArrowLeft } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/use-toast';
import { useNavigate } from 'react-router-dom';

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

interface AnalysisResult {
  id: string;
  text: string;
  summary: {
    word_count: number;
    sentence_count: number;
    toxic_word_count: number;
  };
  predictions: {
    toxicity_score: number;
    toxicity_level: string;
    category: string;
    categories: {
      toxic: number;
      severe_toxic: number;
      insult: number;
      threat: number;
      obscene: number;
      hate_speech: number;
      cyberbullying: number;
      harassment: number;
      abuse: number;
      identity_hate: number;
    };
    confidence: number;
  };
  toxic_words: string[];
  highlighted_text: string;
  timestamp: string;
  model_version: string;
}

const AnalyzePage = () => {
  const [activeTab, setActiveTab] = useState('analyze');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [history, setHistory] = useState<AnalysisResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) {
      navigate('/auth');
      return;
    }
    fetchHistory();
  }, [user, navigate]);

  const fetchHistory = async () => {
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/analyze/history`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (res.ok) {
        const data = await res.json();
        // Backend returns 'analyses', not 'results'
        setHistory(data.analyses || []);
      }
    } catch (err) {
      console.error('Failed to fetch history:', err);
    }
  };

  const analyzeText = async () => {
    if (!text.trim()) {
      setError('Please enter text to analyze');
      return;
    }

    setLoading(true);
    setError(null);
    
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/analyze/text`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: JSON.stringify({ text }),
      });

      if (!res.ok) {
        throw new Error(`Analysis failed: ${res.statusText}`);
      }

      const data = await res.json();
      setResult(data);
      setActiveTab('results');
      toast({
        title: 'Success',
        description: 'Text analyzed successfully',
      });
      
      // Refresh history
      fetchHistory();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Analysis failed';
      setError(errorMsg);
      toast({
        title: 'Error',
        description: errorMsg,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const analyzeFile = async () => {
    if (!file) {
      setError('Please select a file to upload');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/analyze/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });

      if (!res.ok) {
        throw new Error(`Upload failed: ${res.statusText}`);
      }

      const data = await res.json();
      setResult(data);
      setFile(null);
      setActiveTab('results');
      toast({
        title: 'Success',
        description: 'File analyzed successfully',
      });
      
      fetchHistory();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Upload failed';
      setError(errorMsg);
      toast({
        title: 'Error',
        description: errorMsg,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const exportPDF = async () => {
    if (!result) return;

    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/analyze/export-pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: JSON.stringify({ result }),
      });

      if (res.ok) {
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `analysis-${Date.now()}.pdf`;
        a.click();
        window.URL.revokeObjectURL(url);
      }
    } catch (err) {
      toast({
        title: 'Error',
        description: 'Failed to export PDF',
        variant: 'destructive',
      });
    }
  };

  const getToxicityColor = (score: number) => {
    if (score < 0.2) return 'bg-green-100 text-green-800';
    if (score < 0.5) return 'bg-yellow-100 text-yellow-800';
    if (score < 0.8) return 'bg-orange-100 text-orange-800';
    return 'bg-red-100 text-red-800';
  };

  const getToxicityLabel = (score: number) => {
    if (score < 0.2) return 'Safe';
    if (score < 0.5) return 'Mild Toxic';
    if (score < 0.8) return 'Toxic';
    return 'Severe Toxic';
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-blue-600 hover:text-blue-700 font-medium mb-4 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
            Back to Home
          </button>
          <h1 className="text-4xl font-bold text-slate-900 mb-2">🔍 Analyze Content</h1>
          <p className="text-slate-600">
            Detect cyberbullying, toxic language, and analyze sentiment in your text
          </p>
        </div>

        {/* Main Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3 bg-gradient-to-r from-slate-100 to-slate-200 p-1 rounded-xl shadow-md">
            <TabsTrigger 
              value="analyze"
              className="text-sm md:text-base font-medium data-[state=active]:bg-white data-[state=active]:shadow-lg data-[state=active]:text-blue-600 rounded-lg"
            >
              📝 Analyze
            </TabsTrigger>
            <TabsTrigger 
              value="results"
              disabled={!result}
              className="text-sm md:text-base font-medium data-[state=active]:bg-white data-[state=active]:shadow-lg data-[state=active]:text-blue-600 rounded-lg"
            >
              📊 Results
            </TabsTrigger>
            <TabsTrigger 
              value="history"
              className="text-sm md:text-base font-medium data-[state=active]:bg-white data-[state=active]:shadow-lg data-[state=active]:text-blue-600 rounded-lg"
            >
              ⏰ History
            </TabsTrigger>
          </TabsList>

          {/* Analyze Tab */}
          <TabsContent value="analyze" className="space-y-6 mt-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Text Input */}
              <Card className="p-6 bg-white shadow-lg">
                <h3 className="text-lg font-semibold mb-4 flex items-center">
                  <Send className="w-5 h-5 mr-2 text-blue-500" />
                  Paste Text
                </h3>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Paste paragraphs, emails, chat logs, or documents here..."
                  className="w-full h-64 p-4 border-2 border-slate-300 rounded-lg font-medium text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 resize-none"
                />
                <div className="mt-4 flex items-center justify-between text-sm">
                  <span className="text-slate-600">
                    {text.length} characters | {text.split(/\s+/).filter(Boolean).length} words
                  </span>
                  <Button
                    onClick={analyzeText}
                    disabled={loading || !text.trim()}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    {loading ? 'Analyzing...' : 'Analyze Text'}
                  </Button>
                </div>
              </Card>

              {/* File Upload */}
              <Card className="p-6 bg-white shadow-lg">
                <h3 className="text-lg font-semibold mb-4 flex items-center">
                  <Upload className="w-5 h-5 mr-2 text-green-500" />
                  Upload File
                </h3>
                <div className="border-2 border-dashed border-slate-300 rounded-lg p-12 text-center hover:border-green-500 hover:bg-green-50 transition-all">
                  <input
                    type="file"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    accept=".txt,.docx,.pdf,.csv,.json"
                    className="hidden"
                    id="file-upload"
                  />
                  <label htmlFor="file-upload" className="cursor-pointer">
                    <div className="text-4xl mb-2">📄</div>
                    <p className="text-slate-700 font-medium">
                      {file ? file.name : 'Click to upload or drag and drop'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      TXT, DOCX, PDF, CSV, JSON
                    </p>
                  </label>
                </div>
                <Button
                  onClick={analyzeFile}
                  disabled={loading || !file}
                  className="w-full mt-4 bg-green-600 hover:bg-green-700"
                >
                  {loading ? 'Uploading...' : 'Upload & Analyze'}
                </Button>
              </Card>
            </div>

            {error && (
              <Card className="p-4 bg-red-50 border border-red-200">
                <div className="flex items-center gap-3">
                  <AlertCircle className="w-5 h-5 text-red-600" />
                  <span className="text-red-700">{error}</span>
                </div>
              </Card>
            )}
          </TabsContent>

          {/* Results Tab */}
          <TabsContent value="results" className="space-y-6 mt-6">
            {result && (
              <>
                {/* Quick Summary */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <Card className="p-4 bg-gradient-to-br from-blue-50 to-blue-100 border-l-4 border-blue-500">
                    <p className="text-xs text-blue-600 font-bold uppercase">Words</p>
                    <p className="text-3xl font-bold text-blue-900">{result.summary.word_count}</p>
                  </Card>
                  <Card className="p-4 bg-gradient-to-br from-purple-50 to-purple-100 border-l-4 border-purple-500">
                    <p className="text-xs text-purple-600 font-bold uppercase">Sentences</p>
                    <p className="text-3xl font-bold text-purple-900">{result.summary.sentence_count}</p>
                  </Card>
                  <Card className="p-4 bg-gradient-to-br from-red-50 to-red-100 border-l-4 border-red-500">
                    <p className="text-xs text-red-600 font-bold uppercase">Toxic Words</p>
                    <p className="text-3xl font-bold text-red-900">{result.summary.toxic_word_count}</p>
                  </Card>
                  <Card className={`p-4 bg-gradient-to-br border-l-4 ${getToxicityColor(result.predictions.toxicity_score)}`}>
                    <p className="text-xs font-bold uppercase opacity-75">Toxicity</p>
                    <p className="text-3xl font-bold">{(result.predictions.toxicity_score * 100).toFixed(1)}%</p>
                  </Card>
                </div>

                {/* Predictions */}
                <Card className="p-6 bg-white shadow-lg">
                  <h3 className="text-xl font-bold mb-6">📊 Analysis Results</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <div>
                        <p className="text-sm font-medium text-slate-600 mb-1">Cyberbullying Detection</p>
                        <Badge 
                          className={result.predictions.cyberbullying === 'Bullying' ? 'bg-red-600' : 'bg-green-600'}
                        >
                          {result.predictions.cyberbullying}
                        </Badge>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-600 mb-1">Toxicity Level</p>
                        <Badge className={getToxicityColor(result.predictions.toxicity_score)}>
                          {getToxicityLabel(result.predictions.toxicity_score)}
                        </Badge>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-600 mb-1">Language Type</p>
                        <Badge className="bg-orange-600">{result.predictions.language_type}</Badge>
                      </div>
                    </div>
                    <div className="space-y-4">
                      <div>
                        <p className="text-sm font-medium text-slate-600 mb-1">Sentiment</p>
                        <Badge 
                          className={
                            result.predictions.sentiment === 'Positive' 
                              ? 'bg-green-600' 
                              : result.predictions.sentiment === 'Neutral' 
                              ? 'bg-slate-600' 
                              : 'bg-red-600'
                          }
                        >
                          {result.predictions.sentiment}
                        </Badge>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-600 mb-1">Confidence Score</p>
                        <div className="w-full bg-slate-200 rounded-full h-2">
                          <div 
                            className="bg-blue-600 h-2 rounded-full transition-all"
                            style={{ width: `${result.predictions.confidence * 100}%` }}
                          />
                        </div>
                        <p className="text-xs text-slate-600 mt-1">{(result.predictions.confidence * 100).toFixed(1)}%</p>
                      </div>
                    </div>
                  </div>
                </Card>

                {/* Toxic Words */}
                {result.toxic_words.length > 0 && (
                  <Card className="p-6 bg-white shadow-lg">
                    <h3 className="text-lg font-bold mb-4">⚠️ Detected Toxic Words</h3>
                    <div className="flex flex-wrap gap-2">
                      {result.toxic_words.map((word, idx) => (
                        <Badge key={idx} className="bg-red-600 text-white">
                          {word}
                        </Badge>
                      ))}
                    </div>
                  </Card>
                )}

                {/* Highlighted Text */}
                <Card className="p-6 bg-white shadow-lg">
                  <h3 className="text-lg font-bold mb-4">📄 Text with Highlights</h3>
                  <div 
                    className="p-4 bg-slate-50 rounded-lg font-serif text-slate-900 leading-relaxed border border-slate-200 overflow-x-auto"
                    dangerouslySetInnerHTML={{ __html: result.highlighted_text }}
                  />
                </Card>

                {/* Export Button */}
                <div className="flex gap-3">
                  <Button
                    onClick={exportPDF}
                    className="bg-indigo-600 hover:bg-indigo-700"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Export as PDF
                  </Button>
                  <Button
                    onClick={() => {
                      setResult(null);
                      setText('');
                      setActiveTab('analyze');
                    }}
                    variant="outline"
                  >
                    Analyze Another
                  </Button>
                </div>
              </>
            )}
          </TabsContent>

          {/* History Tab */}
          <TabsContent value="history" className="space-y-6 mt-6">
            {history.length > 0 ? (
              <div className="space-y-4">
                {history.map((item) => (
                  <Card 
                    key={item.id}
                    className="p-4 bg-white shadow-md hover:shadow-lg transition-shadow cursor-pointer"
                    onClick={() => {
                      setResult(item);
                      setActiveTab('results');
                    }}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <p className="font-medium text-slate-900 line-clamp-2">{item.text.substring(0, 100)}...</p>
                        <div className="flex items-center gap-3 mt-2 text-sm">
                          <span className="text-slate-500">{new Date(item.timestamp).toLocaleString()}</span>
                          <Badge className={getToxicityColor(item.predictions.toxicity_score)}>
                            {(item.predictions.toxicity_score * 100).toFixed(1)}% Toxic
                          </Badge>
                        </div>
                      </div>
                      <Badge 
                        className={item.predictions.cyberbullying === 'Bullying' ? 'bg-red-600' : 'bg-green-600'}
                      >
                        {item.predictions.cyberbullying}
                      </Badge>
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <Card className="p-12 bg-white text-center">
                <History className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                <p className="text-slate-600">No analysis history yet. Start by analyzing some content!</p>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default AnalyzePage;
