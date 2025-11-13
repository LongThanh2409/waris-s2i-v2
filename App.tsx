import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Download, FileText, ImageIcon, ChevronsRight, AlertTriangle, X, Archive, Image as ImageIconLucide, Bookmark, UploadCloud, Trash2, ALargeSmall, Clapperboard, ListOrdered, Check, KeyRound } from 'lucide-react';
import { generatePrompts, generateImage, analyzeImageStyle } from './services/gemini';
import { generateImageWithStability } from './services/stability';
import { readTextFromFile, downloadImagesAsZip, fileToBase64 } from './utils/fileHelper';
import { GeneratedImage, AspectRatio, AppState } from './types';
import { Modal } from './components/Modal';
import { ApiModal } from './components/ApiModal';

const ASPECT_RATIOS: AspectRatio[] = ["16:9", "9:16", "4:3", "3:4", "1:1"];

type PromptSource = 'script' | 'custom';

const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

export default function App() {
  const [script, setScript] = useState('');
  const [niche, setNiche] = useState('');
  const [imageStyle, setImageStyle] = useState('cinematic, photorealistic, 4k');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [generatedPrompts, setGeneratedPrompts] = useState<string[]>([]);
  const [generatedImages, setGeneratedImages] = useState<GeneratedImage[]>([]);
  const [appState, setAppState] = useState<AppState>(AppState.IDLE);
  const [progressMessage, setProgressMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [imagePreviewModalOpen, setImagePreviewModalOpen] = useState(false);
  const [currentPreviewImage, setCurrentPreviewImage] = useState<GeneratedImage | null>(null);
  const [promptSource, setPromptSource] = useState<PromptSource>('script');
  const [customPrompts, setCustomPrompts] = useState('');
  const [finalImageStyle, setFinalImageStyle] = useState('');


  const [referenceImageFile, setReferenceImageFile] = useState<File | null>(null);
  const [referenceImagePreviewUrl, setReferenceImagePreviewUrl] = useState<string | null>(null);
  const [numberOfScenes, setNumberOfScenes] = useState('');

  const [geminiApiKey, setGeminiApiKey] = useState<string | null>(null);
  const [stabilityApiKey, setStabilityApiKey] = useState<string | null>(null);
  const [isApiModalOpen, setIsApiModalOpen] = useState(false);

  const aiRequestPrompt = useRef('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const referenceImageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const savedGeminiKey = localStorage.getItem('geminiApiKey');
    const savedStabilityKey = localStorage.getItem('stabilityApiKey');
    if (savedGeminiKey) setGeminiApiKey(savedGeminiKey);
    if (savedStabilityKey) setStabilityApiKey(savedStabilityKey);
  }, []);

  const handleSaveApiKeys = (geminiKey: string, stabilityKey: string) => {
    setGeminiApiKey(geminiKey);
    setStabilityApiKey(stabilityKey);
    localStorage.setItem('geminiApiKey', geminiKey);
    localStorage.setItem('stabilityApiKey', stabilityKey);
    setError(null); // Clear any previous "API key not set" errors
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      try {
        setScript(await readTextFromFile(file));
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể đọc tệp.');
        setScript('');
      }
    }
  };

  const handleReferenceImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
        setReferenceImageFile(file);
        setReferenceImagePreviewUrl(URL.createObjectURL(file));
        setError(null);
    } else if (file) {
        setError("Vui lòng tải lên một tệp ảnh hợp lệ (ví dụ: JPG, PNG, WEBP).");
    }
  };

  const removeReferenceImage = () => {
    setReferenceImageFile(null);
    if(referenceImagePreviewUrl) {
        URL.revokeObjectURL(referenceImagePreviewUrl);
    }
    setReferenceImagePreviewUrl(null);
    if(referenceImageInputRef.current) {
        referenceImageInputRef.current.value = '';
    }
  };


  const handleGeneratePrompts = useCallback(async () => {
    if (!geminiApiKey) {
      setError("Vui lòng thiết lập API key Google Gemini của bạn trước.");
      setIsApiModalOpen(true);
      return;
    }

    setError(null);
    setProgressMessage('Bắt đầu tạo câu lệnh...');
    setGeneratedImages([]);
    setGeneratedPrompts([]);
    aiRequestPrompt.current = '';
    setAppState(AppState.GENERATING_PROMPTS);

    try {
        let prompts: string[] = [];
        let effectiveImageStyle = imageStyle;

        if (referenceImageFile) {
            setProgressMessage('Đang phân tích phong cách ảnh tham khảo...');
            try {
                const imageData = await fileToBase64(referenceImageFile);
                const styleFromImage = await analyzeImageStyle(imageData, geminiApiKey);
                effectiveImageStyle = `${styleFromImage}, ${imageStyle}`;
            } catch (err) {
                const errorMessage = err instanceof Error ? err.message : 'Không thể phân tích ảnh tham khảo.';
                setError(errorMessage);
                setAppState(AppState.IDLE);
                return;
            }
        }
        setFinalImageStyle(effectiveImageStyle);

        if (promptSource === 'script') {
            if (!script.trim()) {
                setError('Kịch bản không được để trống.');
                setAppState(AppState.IDLE);
                return;
            }
            setProgressMessage('Đang phân tích kịch bản và tạo câu lệnh...');
            const scenes = parseInt(numberOfScenes, 10);
            const finalNumberOfScenes = !isNaN(scenes) && scenes > 0 ? scenes : undefined;

            const { prompts: generated, requestPrompt } = await generatePrompts(script, effectiveImageStyle, niche, geminiApiKey, finalNumberOfScenes);
            prompts = generated;
            setGeneratedPrompts(prompts);
            aiRequestPrompt.current = requestPrompt;
        } else { 
            if (!customPrompts.trim()) {
                setError('Trường câu lệnh tùy chỉnh không được để trống.');
                setAppState(AppState.IDLE);
                return;
            }
            
            const promptRegex = /^\s*(\d+)\s*[:=\-.]\s*(.+)$/;
            const parsedPrompts: { index: number; text: string }[] = [];

            customPrompts.trim().split('\n').forEach(line => {
                const match = line.trim().match(promptRegex);
                if (match) {
                    parsedPrompts.push({
                        index: parseInt(match[1], 10),
                        text: match[2].trim()
                    });
                }
            });

            if (parsedPrompts.length === 0) {
                setError('Không tìm thấy câu lệnh được đánh số hợp lệ. Sử dụng định dạng như "1. Câu lệnh của bạn".');
                setAppState(AppState.IDLE);
                return;
            }

            prompts = parsedPrompts
                .sort((a, b) => a.index - b.index)
                .map(p => p.text);
            
            setGeneratedPrompts(prompts);
        }
        
        if (prompts.length === 0) {
            setError("Không có câu lệnh nào được tạo ra hoặc cung cấp.");
            setAppState(AppState.IDLE);
            return;
        }
      
        setAppState(AppState.PROMPTS_READY);
        setProgressMessage(`Đã tạo thành công ${prompts.length} câu lệnh. Sẵn sàng để tạo ảnh.`);

    } catch (err) {
        console.error(err);
        const errorMessage = err instanceof Error ? err.message : 'Đã xảy ra lỗi không xác định.';
        setError(errorMessage);
        setAppState(AppState.IDLE);
    }
  }, [script, imageStyle, niche, promptSource, customPrompts, referenceImageFile, numberOfScenes, geminiApiKey]);

  const handleGenerateImages = useCallback(async () => {
    if (!geminiApiKey) {
      setError("Vui lòng thiết lập API key Google Gemini của bạn trước.");
      setIsApiModalOpen(true);
      return;
    }
    if (generatedPrompts.length === 0) {
        setError("Không có câu lệnh nào để tạo ảnh.");
        return;
    }
    
    setError(null);
    setAppState(AppState.GENERATING_IMAGES);
    const imageResults: GeneratedImage[] = [];

    for (let i = 0; i < generatedPrompts.length; i++) {
        setProgressMessage(`Đang tạo ảnh ${i + 1} trên ${generatedPrompts.length}...`);

        if (i > 0) {
            await delay(1200);
        }

        let finalPrompt = generatedPrompts[i];
        if (promptSource === 'custom' && finalImageStyle.trim()) {
            finalPrompt = `${generatedPrompts[i]}, ${finalImageStyle}`;
        }

        let result = await generateImage(finalPrompt, aspectRatio, geminiApiKey);
        let engine: GeneratedImage['engine'] = 'google';

        if (result.error && result.error.includes('safety reasons') && stabilityApiKey) {
            setProgressMessage(`Câu lệnh ${i + 1} bị Google từ chối. Đang thử lại với Stability AI...`);
            engine = 'stability';
            result = await generateImageWithStability(finalPrompt, aspectRatio, stabilityApiKey);
            
            if (result.error) {
                result.error = `Google đã chặn câu lệnh. Stability AI cũng thất bại: ${result.error}`;
            }
        } else if (result.error && result.error.includes('safety reasons') && !stabilityApiKey) {
            result.error = "Câu lệnh bị Google chặn. Chưa cung cấp key Stability AI để dự phòng.";
        }

        const newImage: GeneratedImage = {
            prompt: generatedPrompts[i],
            base64: result.base64 || undefined,
            url: result.base64 ? `data:image/jpeg;base64,${result.base64}` : undefined,
            error: result.base64 ? undefined : (result.error || 'Tạo ảnh thất bại.'),
            engine,
        };
        
        imageResults.push(newImage);
        setGeneratedImages([...imageResults]);
    }
  
    setAppState(AppState.DONE);
    const successfulImages = imageResults.filter(img => !img.error).length;
    if (successfulImages === generatedPrompts.length) {
        setProgressMessage('Tất cả các ảnh đã được tạo thành công!');
    } else {
        setProgressMessage(`Đã tạo ${successfulImages} trên ${generatedPrompts.length} ảnh. Một số câu lệnh có thể đã thất bại.`);
    }
  }, [generatedPrompts, finalImageStyle, aspectRatio, promptSource, geminiApiKey, stabilityApiKey]);

  const downloadPrompts = () => {
    const blob = new Blob([generatedPrompts.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cau_lenh_da_tao.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const openImagePreview = (image: GeneratedImage) => {
    setCurrentPreviewImage(image);
    setImagePreviewModalOpen(true);
  };
  
  const isLoading = appState === AppState.GENERATING_PROMPTS || appState === AppState.GENERATING_IMAGES;
  const isScriptMode = promptSource === 'script';

  const wordCount = isScriptMode && script.trim() ? script.trim().split(/\s+/).filter(Boolean).length : 0;
  const characterCount = isScriptMode ? script.length : 0;
  const recommendedScenes = wordCount > 0 ? Math.ceil((wordCount / 100) * 3) : 0;

  return (
    <div className="min-h-screen bg-gray-900 text-gray-200 font-sans p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto">
        <header className="text-center mb-8 relative">
          <h1 className="text-4xl sm:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-primary-400 to-primary-600">
            Waris S2i Dễ Dàng
          </h1>
          <p className="mt-2 text-lg text-gray-400">Studio chuyển đổi kịch bản thành hình ảnh bằng AI của bạn</p>
           <button 
            onClick={() => setIsApiModalOpen(true)} 
            className="absolute top-0 right-0 p-2 bg-gray-700/50 hover:bg-gray-600/50 rounded-full text-gray-300 hover:text-white transition-colors"
            title="Quản lý API Keys"
          >
            <KeyRound className="w-6 h-6" />
          </button>
        </header>

        <main className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Left Column: Inputs & Controls */}
          <div className="flex flex-col gap-6 p-6 bg-gray-800/50 rounded-2xl border border-gray-700 shadow-lg">
            
            <section>
              <label className="flex items-center text-lg font-semibold mb-2 text-gray-300">
                <FileText className="w-5 h-5 mr-2 text-primary-400" />
                1. Cung cấp nội dung
              </label>
              <div className="flex bg-gray-900 border border-gray-700 rounded-lg p-1 mb-3">
                <button onClick={() => setPromptSource('script')} disabled={isLoading} className={`flex-1 p-2 text-sm font-semibold rounded-md transition-colors ${!isScriptMode ? 'text-gray-400 hover:bg-gray-700' : 'bg-primary-600 text-white'}`}>Từ Kịch bản</button>
                <button onClick={() => setPromptSource('custom')} disabled={isLoading} className={`flex-1 p-2 text-sm font-semibold rounded-md transition-colors ${isScriptMode ? 'text-gray-400 hover:bg-gray-700' : 'bg-primary-600 text-white'}`}>Từ Câu lệnh</button>
              </div>

              {isScriptMode ? (
                <div className="flex flex-col gap-4">
                    <div className="flex justify-around items-center p-2 bg-gray-900 border border-gray-700 rounded-lg text-xs text-gray-400">
                        <div className="flex items-center gap-1.5" title="Số từ">
                            <FileText className="w-4 h-4" />
                            <span><span className="font-semibold text-gray-200">{wordCount}</span> từ</span>
                        </div>
                        <div className="h-5 w-px bg-gray-700"></div>
                        <div className="flex items-center gap-1.5" title="Số ký tự">
                            <ALargeSmall className="w-4 h-4" />
                            <span><span className="font-semibold text-gray-200">{characterCount}</span> ký tự</span>
                        </div>
                         <div className="h-5 w-px bg-gray-700"></div>
                        <div className="flex items-center gap-1.5" title="Số cảnh đề xuất (3 cảnh/100 từ)">
                            <Clapperboard className="w-4 h-4" />
                            <span><span className="font-semibold text-gray-200">{recommendedScenes}</span> cảnh</span>
                        </div>
                    </div>

                  <textarea
                    id="script-input"
                    value={script}
                    onChange={(e) => setScript(e.target.value)}
                    placeholder="Dán kịch bản của bạn vào đây, hoặc tải lên một tệp. AI sẽ tạo một câu lệnh cho mỗi đoạn văn hoặc cảnh logic."
                    className="w-full h-32 p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors"
                    disabled={isLoading}
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full text-center px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 font-semibold rounded-lg transition-colors disabled:opacity-50"
                    disabled={isLoading}
                  >
                    Tải lên Tệp Kịch bản (.txt, .docx)
                  </button>
                  <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".txt,.docx" className="hidden" />
                  
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                       <div>
                          <label htmlFor="scenes-input" className="flex items-center text-sm font-semibold mb-2 text-gray-300">
                            <ListOrdered className="w-4 h-4 mr-2 text-primary-400" />
                            Số lượng cảnh
                          </label>
                          <input
                            id="scenes-input"
                            type="number"
                            value={numberOfScenes}
                            onChange={(e) => setNumberOfScenes(e.target.value)}
                            placeholder={`ví dụ: ${recommendedScenes > 0 ? recommendedScenes : 5}`}
                            className="w-full p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors"
                            disabled={isLoading}
                            min="1"
                          />
                          <p className="text-xs text-gray-500 mt-1">Tùy chọn. AI sẽ quyết định nếu để trống.</p>
                       </div>
                       <div>
                          <label htmlFor="niche-input" className="flex items-center text-sm font-semibold mb-2 text-gray-300">
                            <Bookmark className="w-4 h-4 mr-2 text-primary-400" />
                            Chủ đề / Lĩnh vực
                          </label>
                          <input
                            id="niche-input"
                            type="text"
                            value={niche}
                            onChange={(e) => setNiche(e.target.value)}
                            placeholder="ví dụ: thiết bị tương lai"
                            className="w-full p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors"
                            disabled={isLoading}
                          />
                           <p className="text-xs text-gray-500 mt-1">Tùy chọn. Cung cấp bối cảnh cho AI.</p>
                        </div>
                   </div>
                </div>
              ) : (
                <textarea
                  id="custom-prompts-input"
                  value={customPrompts}
                  onChange={(e) => setCustomPrompts(e.target.value)}
                  placeholder="Sử dụng số để sắp xếp các câu lệnh, ví dụ: '1. Một thành phố tương lai' hoặc '2=Một con robot'."
                  className="w-full h-60 p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors"
                  disabled={isLoading}
                />
              )}
            </section>
            
            <section>
              <h3 className="flex items-center text-lg font-semibold mb-2 text-gray-300">
                  <ImageIcon className="w-5 h-5 mr-2 text-primary-400" />
                  2. Xác định Phong cách Ảnh
              </h3>
              <div className="flex flex-col gap-4 p-4 bg-gray-900/50 border border-gray-700 rounded-lg">
                  <div>
                      <label className="text-sm font-semibold text-gray-300 mb-1 block">Ảnh tham khảo (Tùy chọn)</label>
                      <p className="text-xs text-gray-500 mb-2">Tải lên một ảnh để tự động phân tích và áp dụng phong cách của nó.</p>
                      <input type="file" ref={referenceImageInputRef} onChange={handleReferenceImageChange} accept="image/*" className="hidden" />
                      {referenceImagePreviewUrl ? (
                          <div className="relative group w-full p-2 border border-dashed border-gray-600 rounded-lg flex items-center gap-3">
                              <img src={referenceImagePreviewUrl} alt="Reference Preview" className="w-16 h-16 object-cover rounded-md" />
                              <div className="flex-1 text-sm">
                                  <p className="font-semibold text-gray-200 truncate">{referenceImageFile?.name}</p>
                                  <p className="text-gray-400">{(referenceImageFile!.size / 1024).toFixed(1)} KB</p>
                              </div>
                              <button onClick={removeReferenceImage} disabled={isLoading} className="absolute top-1 right-1 p-1.5 bg-gray-800/50 hover:bg-red-900/70 rounded-full text-gray-400 hover:text-white transition-colors">
                                  <Trash2 className="w-4 h-4" />
                              </button>
                          </div>
                      ) : (
                          <button onClick={() => referenceImageInputRef.current?.click()} disabled={isLoading} className="w-full p-4 border-2 border-dashed border-gray-600 hover:border-primary-500 rounded-lg flex flex-col items-center justify-center text-gray-400 hover:text-primary-400 transition-colors disabled:opacity-50">
                              <UploadCloud className="w-8 h-8 mb-2" />
                              <span className="text-sm font-semibold">Tải lên Ảnh</span>
                          </button>
                      )}
                  </div>
                  
                  <div className="h-px bg-gray-700"></div>

                  <div>
                      <label htmlFor="style-input" className="text-sm font-semibold text-gray-300 mb-1 block">Từ khóa Phong cách</label>
                      <p className="text-xs text-gray-500 mb-2">Thêm từ khóa để kết hợp với phong cách tham khảo.</p>
                      <input
                          id="style-input"
                          type="text"
                          value={imageStyle}
                          onChange={(e) => setImageStyle(e.target.value)}
                          placeholder="ví dụ: chi tiết cao, điện ảnh, 4k"
                          className="w-full p-3 bg-gray-900 border border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors"
                          disabled={isLoading}
                      />
                  </div>
              </div>
            </section>

            <section>
               <h3 className="flex items-center text-lg font-semibold mb-3 text-gray-300">
                <ImageIconLucide className="w-5 h-5 mr-2 text-primary-400" />
                3. Tỷ lệ khung hình
              </h3>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {ASPECT_RATIOS.map((ratio) => (
                  <button
                    key={ratio}
                    onClick={() => setAspectRatio(ratio)}
                    className={`p-2 text-center rounded-lg font-medium transition-all ${
                      aspectRatio === ratio
                        ? 'bg-primary-600 text-white ring-2 ring-primary-400'
                        : 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                    }`}
                    disabled={isLoading}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </section>

             {!geminiApiKey && (
              <div className="p-3 mt-4 bg-yellow-900/50 border border-yellow-700 text-yellow-300 rounded-lg flex items-center gap-3 text-sm">
                  <AlertTriangle className="w-6 h-6 flex-shrink-0" />
                  <div>
                      API Key Google Gemini của bạn chưa được thiết lập. 
                      <button onClick={() => setIsApiModalOpen(true)} className="font-bold underline hover:text-yellow-200 ml-1">Nhấn vào đây để thêm.</button>
                  </div>
              </div>
            )}
            
            <button
                onClick={handleGeneratePrompts}
                disabled={!geminiApiKey || isLoading || (promptSource === 'script' && !script.trim()) || (promptSource === 'custom' && !customPrompts.trim())}
                className="w-full flex items-center justify-center gap-3 py-3 px-6 text-lg font-bold text-white bg-primary-600 rounded-lg hover:bg-primary-700 transition-transform transform active:scale-95 disabled:bg-gray-600 disabled:cursor-not-allowed disabled:scale-100 mt-auto"
              >
                {appState === AppState.GENERATING_PROMPTS ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Đang tạo câu lệnh...
                  </>
                ) : (
                  <>
                    Tạo Câu lệnh <ChevronsRight className="w-6 h-6" />
                  </>
                )}
            </button>
            {error && <div className="mt-2 p-3 bg-red-900/50 border border-red-700 text-red-300 rounded-lg">{error}</div>}
          </div>

          {/* Right Column: Outputs */}
          <div className="flex flex-col gap-6 p-6 bg-gray-800/50 rounded-2xl border border-gray-700 shadow-lg min-h-[500px]">
            {appState === AppState.IDLE && (
              <div className="flex flex-col items-center justify-center h-full text-center text-gray-500">
                <ImageIcon size={64} className="mb-4" />
                <h2 className="text-2xl font-semibold">Nội dung bạn tạo sẽ xuất hiện ở đây</h2>
                <p className="mt-2 max-w-sm">Điền thông tin ở bên trái và nhấn "Tạo Câu lệnh" để bắt đầu.</p>
              </div>
            )}
            
            {appState > AppState.IDLE && (
              <>
                {isScriptMode && aiRequestPrompt.current && (
                    <div className="flex-shrink-0">
                        <h2 className="text-xl font-semibold text-gray-300 mb-2">Yêu cầu AI cho Câu lệnh</h2>
                        <div className="max-h-40 p-3 bg-gray-900 border border-gray-600 rounded-lg overflow-y-auto">
                            <pre className="text-sm text-gray-400 whitespace-pre-wrap font-mono">
                                {aiRequestPrompt.current}
                            </pre>
                        </div>
                    </div>
                )}

                 {(generatedPrompts.length > 0 || appState === AppState.GENERATING_PROMPTS) && (
                    <div className="flex-shrink-0">
                      <div className="flex justify-between items-center mb-2">
                        <h2 className="text-xl font-semibold text-gray-300">Câu lệnh đã tạo ({generatedPrompts.length})</h2>
                        <div className="flex gap-2">
                            <button
                                onClick={downloadPrompts}
                                disabled={generatedPrompts.length === 0}
                                className="flex items-center gap-2 px-3 py-1.5 text-sm bg-primary-700 hover:bg-primary-600 rounded-md transition-colors disabled:opacity-50"
                            >
                                <Download className="w-4 h-4" /> .txt
                            </button>
                        </div>
                      </div>
                      <div className="h-32 p-3 bg-gray-900 border border-gray-600 rounded-lg overflow-y-auto">
                        {appState === AppState.GENERATING_PROMPTS && <p className="text-gray-400">Đang tạo...</p>}
                        {generatedPrompts.map((p, i) => <p key={i} className="text-sm text-gray-300 py-1 border-b border-gray-700/50 last:border-b-0">{p}</p>)}
                      </div>
                    </div>
                )}
                
                {appState >= AppState.PROMPTS_READY && generatedPrompts.length > 0 && (
                    <div className="text-center my-2">
                         <button
                            onClick={handleGenerateImages}
                            disabled={appState !== AppState.PROMPTS_READY}
                            className="w-full flex items-center justify-center gap-3 py-3 px-6 text-lg font-bold text-white bg-green-600 rounded-lg hover:bg-green-700 transition-transform transform active:scale-95 disabled:bg-gray-600 disabled:cursor-not-allowed disabled:scale-100"
                        >
                            {appState === AppState.GENERATING_IMAGES ? (
                                <>
                                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                    Đang tạo ảnh...
                                </>
                            ) : appState === AppState.DONE ? (
                                <>
                                    <Check className="w-6 h-6" /> Hoàn tất tạo
                                </>
                            ) : (
                                <>
                                    Bắt đầu Tạo ảnh <ChevronsRight className="w-6 h-6" />
                                </>
                            )}
                        </button>
                    </div>
                )}

                <div className="flex-grow flex flex-col">
                   <div className="flex justify-between items-center mb-2">
                        <h2 className="text-xl font-semibold text-gray-300">Ảnh đã tạo</h2>
                        <button
                          onClick={() => downloadImagesAsZip(generatedImages)}
                          disabled={!generatedImages.some(img => !img.error) || isLoading}
                          className="flex items-center gap-2 px-3 py-1.5 text-sm bg-primary-700 hover:bg-primary-600 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <Archive className="w-4 h-4" /> Tải tất cả (.zip)
                        </button>
                   </div>
                   
                   {progressMessage && <div className={`text-center py-2 ${appState === AppState.DONE || appState === AppState.PROMPTS_READY ? 'text-green-400' : 'text-primary-300'}`}>{progressMessage}</div>}

                    <div className="flex-grow bg-gray-900 border border-gray-600 rounded-lg p-4 overflow-y-auto">
                        {generatedImages.length > 0 ? (
                           <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                {generatedImages.map((image, index) => (
                                    <div key={index} className="group relative aspect-w-1 aspect-h-1 bg-gray-800 rounded-lg overflow-hidden">
                                        {image.url ? (
                                            <>
                                                <img src={image.url} alt={image.prompt} className="w-full h-full object-cover"/>
                                                {image.engine && (
                                                    <span className={`absolute top-2 left-2 px-2 py-0.5 text-xs font-bold text-white rounded-full capitalize ${image.engine === 'google' ? 'bg-blue-600' : 'bg-purple-600'}`}>
                                                        {image.engine}
                                                    </span>
                                                )}
                                                <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-2 cursor-pointer" onClick={() => openImagePreview(image)}>
                                                    <p className="text-xs text-white truncate">{image.prompt}</p>
                                                     <a
                                                        href={image.url}
                                                        download={`anh_${image.engine || 'khong_ro'}_${index + 1}.jpeg`}
                                                        onClick={(e) => e.stopPropagation()}
                                                        className="absolute top-2 right-2 p-1.5 bg-white/20 hover:bg-white/40 rounded-full text-white transition-colors"
                                                        title="Tải ảnh"
                                                    >
                                                        <Download className="w-4 h-4"/>
                                                    </a>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-red-900/20 border border-red-800 rounded-lg">
                                                <AlertTriangle className="w-8 h-8 text-red-400 mb-2"/>
                                                <p className="text-sm font-semibold text-red-300">Tạo thất bại</p>
                                                {image.engine && <p className="text-xs text-gray-400 capitalize">bằng {image.engine}</p>}
                                                <p className="text-xs text-gray-400 mt-1">{image.error}</p>
                                                <p className="text-xs text-gray-500 mt-2 line-clamp-2">Câu lệnh: {image.prompt}</p>
                                            </div>
                                        )}
                                    </div>
                                ))}
                           </div>
                        ) : (
                            <div className="flex items-center justify-center h-full text-gray-600">
                                {appState < AppState.GENERATING_IMAGES ? 'Ảnh sẽ xuất hiện ở đây sau khi bắt đầu tạo.' : 'Bắt đầu tạo ảnh...'}
                            </div>
                        )}
                   </div>
                </div>
              </>
            )}
          </div>
        </main>
      </div>

      {imagePreviewModalOpen && currentPreviewImage && (
         <Modal title="Xem trước ảnh" onClose={() => setImagePreviewModalOpen(false)} maxWidth="max-w-4xl">
            <div className="flex flex-col md:flex-row gap-4">
              <div className="flex-shrink-0 md:w-2/3">
                <img src={currentPreviewImage.url!} alt={currentPreviewImage.prompt} className="w-full h-auto object-contain rounded-lg max-h-[70vh]"/>
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-semibold text-primary-400 mb-2">Câu lệnh</h3>
                <p className="p-3 bg-gray-800 rounded-md text-gray-300 text-sm">{currentPreviewImage.prompt}</p>
                <a
                  href={currentPreviewImage.url!}
                  download={`anh_${currentPreviewImage.engine || 'khong_ro'}_${generatedImages.filter(i => !i.error).findIndex(img => img.url === currentPreviewImage.url) + 1}.jpeg`}
                  className="mt-4 w-full flex items-center justify-center gap-2 py-2 px-4 text-md font-semibold text-white bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors"
                >
                  <Download className="w-5 h-5"/> Tải ảnh
                </a>
              </div>
            </div>
         </Modal>
      )}

      {isApiModalOpen && (
        <ApiModal
            onClose={() => setIsApiModalOpen(false)}
            onSave={handleSaveApiKeys}
            initialGeminiKey={geminiApiKey}
            initialStabilityKey={stabilityApiKey}
        />
      )}
    </div>
  );
}