import { useEffect, useState } from 'react';
import { Card } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell } from 'recharts';
import { ArrowLeft, TrendingUp, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/use-toast';
import { useNavigate, Link } from 'react-router-dom';

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:4000';

interface ModelMetrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  roc_auc?: number;
  confusion_matrix?: number[][];
  classification_report?: Record<string, any>;
  threshold?: number;
}

interface MetricsData {
  version: string;
  created_at: string;
  dataset_rows: number;
  datasets_used?: number;
  model_type?: string;
  label_distribution: Record<string, number>;
  best_model: string;
  models: Record<string, ModelMetrics>;
  training_config?: {
    vectorizer_params?: Record<string, any>;
    train_samples?: number;
    test_samples?: number;
  };
}

const MLMetrics = () => {
  const [metrics, setMetrics] = useState<MetricsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('overview');
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (authLoading) return; // Still loading auth
    if (!user) {
      navigate('/auth');
      return;
    }
    fetchMetrics();
  }, [user, authLoading, navigate]);

  const fetchMetrics = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await window.storage.getItem('token');
      const res = await fetch(`${BACKEND_URL}/api/ml/metrics`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (!res.ok) {
        throw new Error(`Failed to fetch metrics: ${res.statusText}`);
      }

      const data = (await res.json()) as MetricsData;
      setMetrics(data);
      setSelectedModel(data.best_model || Object.keys(data.models)[0] || '');
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMsg);
      toast({
        title: 'Error',
        description: 'Failed to load ML metrics',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="text-muted-foreground">Loading ML metrics...</p>
        </div>
      </div>
    );
  }

  if (error || !metrics) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="text-destructive mb-4">{error || 'Failed to load metrics'}</p>
          <Button onClick={fetchMetrics}>Retry</Button>
        </div>
      </div>
    );
  }

  const currentModel = metrics.models[selectedModel];
  if (!currentModel) {
    return <div className="p-4">No metrics available for selected model</div>;
  }

  // Helper to safely extract confusion matrix values
  const getConfusionValue = (row: number, col: number): number => {
    return currentModel.confusion_matrix?.[row]?.[col] ?? 0;
  };

  // Calculate derived metrics from confusion matrix
  const calculateMatrixMetrics = () => {
    const TN = getConfusionValue(0, 0);
    const FP = getConfusionValue(0, 1);
    const FN = getConfusionValue(1, 0);
    const TP = getConfusionValue(1, 1);
    
    const sensitivity = TP / (TP + FN) || 0; // Recall
    const specificity = TN / (TN + FP) || 0;
    const precision = TP / (TP + FP) || 0;
    const accuracy = (TP + TN) / (TP + TN + FP + FN) || 0;
    const f1 = 2 * (precision * sensitivity) / (precision + sensitivity) || 0;
    
    return { sensitivity, specificity, precision, accuracy, f1 };
  };

  const matrixMetrics = calculateMatrixMetrics();

  // Prepare data for charts
  const performanceMetrics = [
    { name: 'Accuracy', value: currentModel.accuracy || 0, numValue: (currentModel.accuracy || 0) * 100 },
    { name: 'Precision', value: currentModel.precision || 0, numValue: (currentModel.precision || 0) * 100 },
    { name: 'Recall', value: currentModel.recall || 0, numValue: (currentModel.recall || 0) * 100 },
    { name: 'F1 Score', value: currentModel.f1 || 0, numValue: (currentModel.f1 || 0) * 100 },
  ];

  // Model comparison data - DEDUPLICATED
  const modelComparison = Array.from(
    new Map(
      Object.entries(metrics.models || {}).map(([name, data]) => [
        (name || 'Unknown').replace(/_/g, ' ').toUpperCase(),
        {
          name: (name || 'Unknown').replace(/_/g, ' ').toUpperCase(),
          accuracy: (data.accuracy || 0) * 100,
          precision: (data.precision || 0) * 100,
          recall: (data.recall || 0) * 100,
          f1: (data.f1 || 0) * 100,
        }
      ])
    ).values()
  );

  // Prepare classification metrics by class - FILTER OUT DUPLICATES AND SUMMARY ROWS
  const classMetrics = Object.entries(currentModel.classification_report || {})
    .filter(([key]) => {
      // Exclude summary rows and weighted/macro averages
      const lowerKey = key.toLowerCase();
      return !['accuracy', 'macro avg', 'weighted avg', 'avg / total'].includes(lowerKey);
    })
    .map(([className, data]: [string, any]) => ({
      class: (className || 'Unknown').replace(/_/g, ' ').toUpperCase(),
      precision: Number(data.precision ?? 0),
      recall: Number(data.recall ?? 0),
      f1: Number(data['f1-score'] ?? 0),
      support: Number(data.support ?? 0),
    }))
    // Remove duplicates by creating a Set of unique class names
    .reduce((acc: typeof classMetrics, metric) => {
      const exists = acc.some(m => m.class === metric.class);
      if (!exists) {
        acc.push(metric);
      }
      return acc;
    }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <Link to="/dashboard">
              <Button variant="outline" size="sm" className="mb-4">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to Dashboard
              </Button>
            </Link>
            <h1 className="text-4xl font-bold text-slate-900">ML Model Metrics</h1>
            <p className="text-slate-600 mt-2">
              Version: <span className="font-mono text-sm bg-slate-200 px-2 py-1 rounded">{metrics.version || 'N/A'}</span>
            </p>
          </div>
          <div>
            <Badge variant="secondary" className="text-base py-2 px-4">
              <CheckCircle2 className="w-4 h-4 mr-2 inline" />
              Best: {(metrics.best_model || 'Unknown').replace(/_/g, ' ').toUpperCase()}
            </Badge>
          </div>
        </div>

        {/* Models Used Section */}
        <Card className="mb-8 p-6 bg-gradient-to-r from-blue-50 to-indigo-50 border-2 border-blue-200">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">🤖 Models Used</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {Array.from(
              new Map(
                Object.entries(metrics.models || {}).map(([modelName, modelData]) => [
                  modelName,
                  { modelName, modelData }
                ])
              ).values()
            ).map(({ modelName, modelData }) => (
              <div 
                key={modelName}
                className={`p-3 rounded-lg border-2 cursor-pointer transition-all ${
                  selectedModel === modelName
                    ? 'border-blue-500 bg-white shadow-md'
                    : 'border-blue-200 bg-white/70 hover:border-blue-400'
                }`}
                onClick={() => setSelectedModel(modelName)}
              >
                <p className="font-semibold text-slate-900">
                  {modelName.replace(/_/g, ' ').toUpperCase()}
                  {metrics.best_model === modelName && (
                    <span className="ml-2 text-xs bg-green-100 text-green-700 px-2 py-1 rounded font-bold">
                      BEST
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  Accuracy: <span className="font-bold text-blue-600">{((modelData.accuracy || 0) * 100).toFixed(1)}%</span> | 
                  F1: <span className="font-bold text-blue-600">{((modelData.f1 || 0) * 100).toFixed(1)}%</span>
                </p>
              </div>
            ))}
          </div>
        </Card>

        {/* Key Performance Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {performanceMetrics.map((metric, idx) => (
            <Card key={metric.name} className="p-6 bg-white shadow-lg hover:shadow-xl transition-shadow">
              <p className="text-slate-600 text-sm font-medium mb-2">{metric.name}</p>
              <p className="text-3xl font-bold text-slate-900">{(metric.numValue).toFixed(1)}%</p>
            </Card>
          ))}
        </div>

        {/* Model Selection Tabs */}
        <div className="mb-8 space-y-4">
          {/* Tab Navigation */}
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-2 md:grid-cols-4 bg-gradient-to-r from-slate-100 to-slate-200 p-1 rounded-xl shadow-md border border-slate-300">
              <TabsTrigger 
                value="overview"
                className="text-sm md:text-base font-medium data-[state=active]:bg-white data-[state=active]:shadow-lg data-[state=active]:text-blue-600 rounded-lg transition-all duration-200"
              >
                📊 Overview
              </TabsTrigger>
              <TabsTrigger 
                value="confusion"
                className="text-sm md:text-base font-medium data-[state=active]:bg-white data-[state=active]:shadow-lg data-[state=active]:text-blue-600 rounded-lg transition-all duration-200"
              >
                🔲 Confusion Matrix
              </TabsTrigger>
              <TabsTrigger 
                value="classification"
                className="text-sm md:text-base font-medium data-[state=active]:bg-white data-[state=active]:shadow-lg data-[state=active]:text-blue-600 rounded-lg transition-all duration-200"
              >
                📈 Classification
              </TabsTrigger>
              <TabsTrigger 
                value="details"
                className="text-sm md:text-base font-medium data-[state=active]:bg-white data-[state=active]:shadow-lg data-[state=active]:text-blue-600 rounded-lg transition-all duration-200"
              >
                ⚙️ Details
              </TabsTrigger>
            </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-6">
            <Card className="p-6 bg-white">
              <h3 className="text-lg font-semibold mb-4 flex items-center">
                <TrendingUp className="w-5 h-5 mr-2 text-blue-500" />
                Performance Summary
              </h3>
              <ResponsiveContainer width="100%" height={320}>
                <BarChart data={performanceMetrics} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" />
                  <YAxis domain={[0, 100]} />
                  <Tooltip formatter={(val: number) => `${val.toFixed(2)}%`} />
                  <Bar dataKey="numValue" fill="#3b82f6" radius={[8, 8, 0, 0]}>
                    {performanceMetrics.map((_, idx) => (
                      <Cell key={idx} fill={['#3b82f6', '#10b981', '#f97316', '#8b5cf6'][idx]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>

            {/* Dataset Stats */}
            <Card className="p-6 bg-white">
              <h3 className="text-lg font-semibold mb-4">Dataset Information</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div className="bg-slate-50 p-4 rounded">
                  <p className="text-slate-600 text-sm">Total Samples</p>
                  <p className="text-2xl font-bold text-slate-900">{metrics.dataset_rows || 0}</p>
                </div>
                {Object.entries(metrics.label_distribution || {})
                  // Remove duplicates by ensuring unique keys
                  .reduce((acc: [string, number][], [label, count]) => {
                    const exists = acc.some(([existingLabel]) => existingLabel === label);
                    if (!exists && label && count) {
                      acc.push([label, count]);
                    }
                    return acc;
                  }, [])
                  .map(([label, count]) => (
                    <div key={label} className="bg-slate-50 p-4 rounded">
                      <p className="text-slate-600 text-sm">{String(label).replace(/_/g, ' ').toUpperCase()}</p>
                      <p className="text-2xl font-bold text-slate-900">{count}</p>
                    </div>
                  ))
                }
              </div>
            </Card>
          </TabsContent>

          {/* Confusion Matrix Tab */}
          <TabsContent value="confusion" className="space-y-6">
            {/* Model Comparison */}
            <Card className="p-6 bg-gradient-to-r from-purple-50 to-blue-50 border-l-4 border-l-purple-500">
              <h3 className="text-xl font-bold text-slate-900 mb-4">📈 All Models Comparison</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-200">
                      <th className="px-4 py-3 text-left font-semibold">Model</th>
                      <th className="px-4 py-3 text-center font-semibold">Accuracy</th>
                      <th className="px-4 py-3 text-center font-semibold">Precision</th>
                      <th className="px-4 py-3 text-center font-semibold">Recall</th>
                      <th className="px-4 py-3 text-center font-semibold">F1 Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {modelComparison.map((model) => (
                      <tr key={model.name} className={`border-b border-slate-200 ${selectedModel === model.name.toLowerCase().replace(/ /g, '_') ? 'bg-blue-100' : 'hover:bg-slate-50'}`}>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {model.name}
                          {metrics.best_model === model.name.toLowerCase().replace(/ /g, '_') && (
                            <span className="ml-2 text-xs bg-green-100 text-green-700 px-2 py-1 rounded font-bold">BEST</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-xs font-bold">{model.accuracy.toFixed(1)}%</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="bg-green-100 text-green-800 px-3 py-1 rounded-full text-xs font-bold">{model.precision.toFixed(1)}%</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="bg-orange-100 text-orange-800 px-3 py-1 rounded-full text-xs font-bold">{model.recall.toFixed(1)}%</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="bg-purple-100 text-purple-800 px-3 py-1 rounded-full text-xs font-bold">{model.f1.toFixed(1)}%</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Current Model Analysis */}
            <Card className="p-6 bg-white border-l-4 border-l-blue-500">
              <div className="mb-6 pb-4 border-b border-slate-200">
                <h3 className="text-2xl font-bold text-slate-900 mb-2">📊 Detailed Analysis - {selectedModel.replace(/_/g, ' ').toUpperCase()}</h3>
                <p className="text-sm text-slate-600">Comprehensive confusion matrix breakdown with performance metrics</p>
              </div>

              {/* Confusion Matrix Visualization */}
              <div className="mb-8 bg-gradient-to-br from-slate-50 to-slate-100 p-8 rounded-lg border-2 border-slate-300">
                <p className="text-sm font-semibold text-slate-700 mb-4 text-center uppercase tracking-wide">Prediction Results Matrix</p>
                <table className="w-full border-collapse mx-auto">
                  <thead>
                    <tr>
                      <th className="p-4 text-center text-sm font-bold text-slate-800 bg-slate-300 border-2 border-slate-400">Actual \ Predicted</th>
                      <th className="p-4 text-center text-sm font-bold text-slate-800 bg-slate-300 border-2 border-slate-400">Negative</th>
                      <th className="p-4 text-center text-sm font-bold text-slate-800 bg-slate-300 border-2 border-slate-400">Positive</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="p-4 font-bold text-slate-800 bg-slate-200 border-2 border-slate-400 text-center">Negative</td>
                      <td className="p-6 text-center border-2 border-slate-400 bg-white">
                        <div className="inline-block bg-green-200 text-green-900 px-8 py-4 rounded-lg font-bold text-2xl border-2 border-green-600">
                          {getConfusionValue(0, 0)}
                        </div>
                        <p className="text-xs text-slate-600 mt-2">True Negatives</p>
                      </td>
                      <td className="p-6 text-center border-2 border-slate-400 bg-white">
                        <div className="inline-block bg-red-200 text-red-900 px-8 py-4 rounded-lg font-bold text-2xl border-2 border-red-600">
                          {getConfusionValue(0, 1)}
                        </div>
                        <p className="text-xs text-slate-600 mt-2">False Positives</p>
                      </td>
                    </tr>
                    <tr>
                      <td className="p-4 font-bold text-slate-800 bg-slate-200 border-2 border-slate-400 text-center">Positive</td>
                      <td className="p-6 text-center border-2 border-slate-400 bg-white">
                        <div className="inline-block bg-orange-200 text-orange-900 px-8 py-4 rounded-lg font-bold text-2xl border-2 border-orange-600">
                          {getConfusionValue(1, 0)}
                        </div>
                        <p className="text-xs text-slate-600 mt-2">False Negatives</p>
                      </td>
                      <td className="p-6 text-center border-2 border-slate-400 bg-white">
                        <div className="inline-block bg-blue-200 text-blue-900 px-8 py-4 rounded-lg font-bold text-2xl border-2 border-blue-600">
                          {getConfusionValue(1, 1)}
                        </div>
                        <p className="text-xs text-slate-600 mt-2">True Positives</p>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Calculated Metrics from Confusion Matrix */}
              <div className="mb-8">
                <p className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-4">Calculated Performance Metrics</p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-gradient-to-br from-green-100 to-green-200 p-4 rounded-lg border-2 border-green-500 shadow-md">
                    <p className="text-xs text-green-700 uppercase font-bold mb-1">Sensitivity (Recall)</p>
                    <p className="text-3xl font-bold text-green-900">{(matrixMetrics.sensitivity * 100).toFixed(1)}%</p>
                    <p className="text-xs text-green-700 mt-2">True positive rate</p>
                  </div>
                  <div className="bg-gradient-to-br from-blue-100 to-blue-200 p-4 rounded-lg border-2 border-blue-500 shadow-md">
                    <p className="text-xs text-blue-700 uppercase font-bold mb-1">Specificity</p>
                    <p className="text-3xl font-bold text-blue-900">{(matrixMetrics.specificity * 100).toFixed(1)}%</p>
                    <p className="text-xs text-blue-700 mt-2">True negative rate</p>
                  </div>
                  <div className="bg-gradient-to-br from-purple-100 to-purple-200 p-4 rounded-lg border-2 border-purple-500 shadow-md">
                    <p className="text-xs text-purple-700 uppercase font-bold mb-1">Precision</p>
                    <p className="text-3xl font-bold text-purple-900">{(matrixMetrics.precision * 100).toFixed(1)}%</p>
                    <p className="text-xs text-purple-700 mt-2">Positive predictive value</p>
                  </div>
                  <div className="bg-gradient-to-br from-indigo-100 to-indigo-200 p-4 rounded-lg border-2 border-indigo-500 shadow-md">
                    <p className="text-xs text-indigo-700 uppercase font-bold mb-1">Accuracy</p>
                    <p className="text-3xl font-bold text-indigo-900">{(matrixMetrics.accuracy * 100).toFixed(1)}%</p>
                    <p className="text-xs text-indigo-700 mt-2">Overall correctness</p>
                  </div>
                </div>
              </div>

              {/* Summary & Analysis */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-6 rounded-lg border border-slate-200">
                <div>
                  <p className="font-semibold text-slate-900 mb-3 text-lg">📋 Summary Statistics</p>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Total Predictions:</span>
                      <span className="font-bold text-slate-900">{getConfusionValue(0, 0) + getConfusionValue(0, 1) + getConfusionValue(1, 0) + getConfusionValue(1, 1)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Correct Predictions:</span>
                      <span className="font-bold text-green-600">{getConfusionValue(0, 0) + getConfusionValue(1, 1)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Incorrect Predictions:</span>
                      <span className="font-bold text-red-600">{getConfusionValue(0, 1) + getConfusionValue(1, 0)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Error Rate:</span>
                      <span className="font-bold text-red-600">{(((getConfusionValue(0, 1) + getConfusionValue(1, 0)) / (getConfusionValue(0, 0) + getConfusionValue(0, 1) + getConfusionValue(1, 0) + getConfusionValue(1, 1))) * 100).toFixed(2)}%</span>
                    </div>
                  </div>
                </div>
                <div>
                  <p className="font-semibold text-slate-900 mb-3 text-lg">🎯 Model Analysis</p>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600">False Positive Rate:</span>
                      <span className="font-bold text-orange-600">{((getConfusionValue(0, 1) / (getConfusionValue(0, 0) + getConfusionValue(0, 1))) * 100).toFixed(2)}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">False Negative Rate:</span>
                      <span className="font-bold text-orange-600">{((getConfusionValue(1, 0) / (getConfusionValue(1, 0) + getConfusionValue(1, 1))) * 100).toFixed(2)}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">ROC-AUC Score:</span>
                      <span className="font-bold text-blue-600">{currentModel.roc_auc ? (currentModel.roc_auc * 100).toFixed(2) : 'N/A'}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Threshold:</span>
                      <span className="font-bold text-slate-900">{currentModel.threshold ?? 'N/A'}</span>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </TabsContent>

          {/* Classification Report Tab */}
          <TabsContent value="classification" className="space-y-6">
            <Card className="p-6 bg-white">
              <h3 className="text-lg font-semibold mb-4">Per-Class Performance</h3>

              {classMetrics.length > 0 ? (
                <>
                  {/* Chart */}
                  <ResponsiveContainer width="100%" height={320}>
                    <BarChart data={classMetrics} margin={{ top: 20, right: 30, left: 0, bottom: 40 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="class" />
                      <YAxis domain={[0, 100]} />
                      <Tooltip formatter={(val: number) => `${(val * 100).toFixed(1)}%`} />
                      <Legend />
                      <Bar dataKey="precision" fill="#10b981" name="Precision" />
                      <Bar dataKey="recall" fill="#f97316" name="Recall" />
                      <Bar dataKey="f1" fill="#8b5cf6" name="F1-Score" />
                    </BarChart>
                  </ResponsiveContainer>

                  {/* Table */}
                  <div className="mt-8 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b-2 border-slate-300 bg-slate-50">
                          <th className="px-4 py-3 text-left font-semibold">Class</th>
                          <th className="px-4 py-3 text-center font-semibold">Precision</th>
                          <th className="px-4 py-3 text-center font-semibold">Recall</th>
                          <th className="px-4 py-3 text-center font-semibold">F1-Score</th>
                          <th className="px-4 py-3 text-center font-semibold">Support</th>
                        </tr>
                      </thead>
                      <tbody>
                        {classMetrics.map((cm) => (
                          <tr key={cm.class} className="border-b border-slate-200 hover:bg-slate-50">
                            <td className="px-4 py-3 font-semibold text-slate-900">{cm.class}</td>
                            <td className="px-4 py-3 text-center">{(cm.precision * 100).toFixed(1)}%</td>
                            <td className="px-4 py-3 text-center">{(cm.recall * 100).toFixed(1)}%</td>
                            <td className="px-4 py-3 text-center font-bold text-blue-600">{(cm.f1 * 100).toFixed(1)}%</td>
                            <td className="px-4 py-3 text-center">{cm.support}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p className="text-slate-500 text-center py-8">No classification data available</p>
              )}
            </Card>
          </TabsContent>

          {/* Details Tab */}
          <TabsContent value="details" className="space-y-6">
            <Card className="p-6 bg-white">
              <h3 className="text-lg font-semibold mb-6">Model Details</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Selected Model</label>
                  <p className="text-slate-900 font-mono bg-slate-50 p-3 rounded text-sm break-all">
                    {selectedModel.replace(/_/g, ' ').toUpperCase()}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">ROC-AUC Score</label>
                  <p className="text-slate-900 font-mono bg-slate-50 p-3 rounded text-sm">
                    {currentModel.roc_auc ? (currentModel.roc_auc * 100).toFixed(2) : 'N/A'}%
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Threshold</label>
                  <p className="text-slate-900 font-mono bg-slate-50 p-3 rounded text-sm">
                    {currentModel.threshold ?? 'N/A'}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Created</label>
                  <p className="text-slate-900 font-mono bg-slate-50 p-3 rounded text-xs">
                    {metrics.created_at ? new Date(metrics.created_at).toLocaleString() : 'N/A'}
                  </p>
                </div>
              </div>

              {/* Model Selection */}
              <div className="pt-6 border-t border-slate-200 mb-6">
                <label className="block text-sm font-medium text-slate-700 mb-4">Available Models</label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {Array.from(
                    new Map(
                      Object.entries(metrics.models || {}).map(([modelName, modelData]) => [
                        modelName,
                        { modelName, modelData }
                      ])
                    ).values()
                  ).map(({ modelName, modelData }) => (
                    <button
                      key={modelName}
                      onClick={() => setSelectedModel(modelName)}
                      className={`p-4 rounded-lg border-2 text-left transition-all ${
                        selectedModel === modelName
                          ? 'border-blue-500 bg-blue-50'
                          : 'border-slate-300 bg-slate-50 hover:border-slate-400'
                      }`}
                    >
                      <p className="font-semibold text-slate-900 mb-1">
                        {modelName.replace(/_/g, ' ').toUpperCase()}
                      </p>
                      <p className="text-xs text-slate-600">
                        Accuracy: {((modelData.accuracy || 0) * 100).toFixed(1)}% | F1: {((modelData.f1 || 0) * 100).toFixed(1)}%
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Training Configuration */}
              <div className="pt-6 border-t border-slate-200">
                <h4 className="text-base font-semibold text-slate-900 mb-4">📋 Training Configuration</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Model Type</label>
                    <p className="text-slate-900 font-mono bg-slate-50 p-3 rounded text-xs break-all">
                      {/* @ts-ignore */}
                      {(metrics as any).model_type || 'VotingClassifier (RF + AdaBoost + LogisticRegression)'}
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Datasets Used</label>
                    <p className="text-slate-900 font-mono bg-slate-50 p-3 rounded text-xs">
                      {/* @ts-ignore */}
                      {(metrics as any).datasets_used || 5} datasets
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Training Samples</label>
                    <p className="text-slate-900 font-mono bg-slate-50 p-3 rounded text-xs">
                      {/* @ts-ignore */}
                      {((metrics as any).training_config?.train_samples || 0).toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Test Samples</label>
                    <p className="text-slate-900 font-mono bg-slate-50 p-3 rounded text-xs">
                      {/* @ts-ignore */}
                      {((metrics as any).training_config?.test_samples || 0).toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
        </div>
      </div>
    </div>
  );
};

export default MLMetrics;
