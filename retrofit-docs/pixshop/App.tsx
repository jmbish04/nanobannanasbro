/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


import React, { useState, useCallback, useRef, useEffect } from 'react';
import ReactCrop, { type Crop, type PixelCrop } from 'react-image-crop';
import { generateEditedImage, generateFilteredImage, generateAdjustedImage, generateEnhancedImage, planEdits, Step } from './services/geminiService';
import Header from './components/Header';
import Spinner from './components/Spinner';
import FilterPanel from './components/FilterPanel';
import AdjustmentPanel from './components/AdjustmentPanel';
import CropPanel from './components/CropPanel';
import { UndoIcon, RedoIcon, BullseyeIcon } from './components/icons';
import StartScreen from './components/StartScreen';
import EnhancePanel from './components/EnhancePanel';
import { ReactCompareSlider, ReactCompareSliderImage } from 'react-compare-slider';
import GuidedEditPanel from './components/GuidedEditPanel';

// Helper to convert a data URL string to a File object
const dataURLtoFile = (dataurl: string, filename: string): File => {
    const arr = dataurl.split(',');
    if (arr.length < 2) throw new Error("Invalid data URL");
    const mimeMatch = arr[0].match(/:(.*?);/);
    if (!mimeMatch || !mimeMatch[1]) throw new Error("Could not parse MIME type from data URL");

    const mime = mimeMatch[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while(n--){
        u8arr[n] = bstr.charCodeAt(n);
    }
    return new File([u8arr], filename, {type:mime});
}

type Tab = 'retouch' | 'enhance' | 'adjust' | 'filters' | 'crop' | 'guided';

const USER_PROVIDED_PROMPT = `Edit the uploaded photo to completely enclose the existing covered patio, extending the lower level living space forward by 8 feet. The new exterior facade of this extended lower level should be clad in Weathered Gray Cedar wood. No other landscaping or furniture should be added.

Specifically, implement these architectural changes:

Lower Level Extension:

Enclose the entire covered patio space. Extend the lower level exterior wall forward by approximately 8 feet, bringing it out to the current edge of the covered patio. This will effectively turn the current patio into an interior room.

Eliminate all existing pillars: The central black pillar and the two black side pillars will no longer be present, as they will be integrated into the new exterior wall.

New Exterior Cladding:

The entire new exterior facade of this extended lower level (the new front face of the house) should be clad in Weathered Gray Cedar wood.

This wood should appear as a cool, silvery-gray, aged wood, with visible grain and texture characteristic of weathered cedar. Use a vertical slat or board-and-batten style for the cladding.

Windows and Doors:

Relocate the existing lower-level windows and glass door forward to the new exterior wall of the extended space. Maintain their current black frames and general proportions. The door should be positioned centrally or as appropriate for the new facade.

The upper level of the house (above the new extended lower level) should remain unchanged in its original dark siding and black-framed windows.

Ground & Upper Level:

The light-colored pea gravel should remain in the foreground.

The existing dark siding and black-framed windows on the upper level of the house must remain completely unchanged.

Do NOT add any plants, olive trees, bioswale, furniture, fire pit, patio flooring, or other landscaping elements. Focus ONLY on the architectural transformation of the lower level and its new Weathered Gray Cedar cladding.`;


const App: React.FC = () => {
  const [history, setHistory] = useState<File[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [prompt, setPrompt] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('guided');
  
  // State for retouch/guided edit selection
  const [selection, setSelection] = useState<Crop>();
  const [completedSelection, setCompletedSelection] = useState<PixelCrop>();

  // State for dedicated crop tool
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [aspect, setAspect] = useState<number | undefined>();
  const imgRef = useRef<HTMLImageElement>(null);

  // State for Guided Edit
  const [complexPrompt, setComplexPrompt] = useState<string>(USER_PROVIDED_PROMPT);
  const [guidedEditPlan, setGuidedEditPlan] = useState<Step[] | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);

  const currentImage = history[historyIndex] ?? null;
  const originalImage = history[0] ?? null;

  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(null);
  const [originalImageUrl, setOriginalImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (currentImage) {
      const url = URL.createObjectURL(currentImage);
      setCurrentImageUrl(url);
      return () => URL.revokeObjectURL(url);
    } else {
      setCurrentImageUrl(null);
    }
  }, [currentImage]);
  
  useEffect(() => {
    if (originalImage) {
      const url = URL.createObjectURL(originalImage);
      setOriginalImageUrl(url);
      return () => URL.revokeObjectURL(url);
    } else {
      setOriginalImageUrl(null);
    }
  }, [originalImage]);


  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  const addImageToHistory = useCallback((newImageFile: File) => {
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(newImageFile);
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    setCrop(undefined);
    setCompletedCrop(undefined);
    setSelection(undefined);
    setCompletedSelection(undefined);
  }, [history, historyIndex]);

  const handleImageUpload = useCallback((file: File) => {
    setError(null);
    setHistory([file]);
    setHistoryIndex(0);
    setActiveTab('guided');
    setCrop(undefined);
    setCompletedCrop(undefined);
    setSelection(undefined);
    setCompletedSelection(undefined);
    setComplexPrompt(USER_PROVIDED_PROMPT);
    setGuidedEditPlan(null);
    setCurrentStepIndex(0);
  }, []);

  const handleGenerate = useCallback(async () => {
    if (!currentImage) {
      setError('No image loaded to edit.');
      return;
    }
    
    if (!prompt.trim()) {
        setError('Please enter a description for your edit.');
        return;
    }

    if (!completedSelection || completedSelection.width === 0) {
        setError('Please select an area on the image to edit.');
        return;
    }

    setIsLoading(true);
    setError(null);
    setConfirmationMessage(null);
    
    try {
        const editedImageUrl = await generateEditedImage(currentImage, prompt, completedSelection);
        const newImageFile = dataURLtoFile(editedImageUrl, `edited-${Date.now()}.png`);
        addImageToHistory(newImageFile);
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
        setError(`Failed to generate the image. ${errorMessage}`);
        console.error(err);
    } finally {
        setIsLoading(false);
    }
  }, [currentImage, prompt, completedSelection, addImageToHistory]);

  const handlePlanEdits = useCallback(async () => {
      if (!complexPrompt.trim()) {
        setError('Please enter a description for your edit plan.');
        return;
      }
      setIsLoading(true);
      setError(null);
      try {
        const plan = await planEdits(complexPrompt);
        setGuidedEditPlan(plan);
        setCurrentStepIndex(0);
        setSelection(undefined);
        setCompletedSelection(undefined);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
        setError(`Failed to create an editing plan. ${errorMessage}`);
        console.error(err);
        setGuidedEditPlan(null);
      } finally {
        setIsLoading(false);
      }
  }, [complexPrompt]);

  const handleApplyGuidedStep = useCallback(async () => {
      if (!currentImage || !guidedEditPlan || !completedSelection) {
          setError('An error occurred. Missing image, plan, or selection area.');
          return;
      }
      const currentStep = guidedEditPlan[currentStepIndex];
      if (!currentStep) {
          setError('No more steps to apply.');
          return;
      }
      
      setIsLoading(true);
      setError(null);
      
      try {
          const editedImageUrl = await generateEditedImage(currentImage, currentStep.promptForImageModel, completedSelection);
          const newImageFile = dataURLtoFile(editedImageUrl, `step-${currentStepIndex}-${Date.now()}.png`);
          addImageToHistory(newImageFile);
          
          setCurrentStepIndex(prevIndex => prevIndex + 1);
      } catch (err) {
          const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
          setError(`Failed to apply step "${currentStep.title}". ${errorMessage}`);
          console.error(err);
      } finally {
          setIsLoading(false);
      }
  }, [currentImage, guidedEditPlan, currentStepIndex, completedSelection, addImageToHistory]);
  
  const handleApplyFilter = useCallback(async (filterPrompt: string) => {
    if (!currentImage) {
      setError('No image loaded to apply a filter to.');
      return;
    }
    
    setIsLoading(true);
    setError(null);
    setConfirmationMessage(null);
    
    try {
        const filteredImageUrl = await generateFilteredImage(currentImage, filterPrompt);
        const newImageFile = dataURLtoFile(filteredImageUrl, `filtered-${Date.now()}.png`);
        addImageToHistory(newImageFile);
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
        setError(`Failed to apply the filter. ${errorMessage}`);
        console.error(err);
    } finally {
        setIsLoading(false);
    }
  }, [currentImage, addImageToHistory]);
  
  const handleApplyAdjustment = useCallback(async (adjustmentPrompt: string) => {
    if (!currentImage) {
      setError('No image loaded to apply an adjustment to.');
      return;
    }
    
    setIsLoading(true);
    setError(null);
    setConfirmationMessage(null);
    
    try {
        const adjustedImageUrl = await generateAdjustedImage(currentImage, adjustmentPrompt);
        const newImageFile = dataURLtoFile(adjustedImageUrl, `adjusted-${Date.now()}.png`);
        addImageToHistory(newImageFile);
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
        setError(`Failed to apply the adjustment. ${errorMessage}`);
        console.error(err);
    } finally {
        setIsLoading(false);
    }
  }, [currentImage, addImageToHistory]);

  const handleApplyEnhancement = useCallback(async (enhancementPrompt: string, enhancementName: string) => {
    if (!currentImage) {
      setError('No image loaded to apply an enhancement to.');
      return;
    }
    
    setIsLoading(true);
    setError(null);
    setConfirmationMessage(null);
    
    try {
        const enhancedImageUrl = await generateEnhancedImage(currentImage, enhancementPrompt);
        const newImageFile = dataURLtoFile(enhancedImageUrl, `enhanced-${Date.now()}.png`);
        addImageToHistory(newImageFile);
        setConfirmationMessage(`'${enhancementName}' enhancement applied successfully!`);
        setTimeout(() => setConfirmationMessage(null), 4000);
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
        setError(`Failed to apply the enhancement. ${errorMessage}`);
        console.error(err);
    } finally {
        setIsLoading(false);
    }
  }, [currentImage, addImageToHistory]);

  const handleApplyCrop = useCallback(() => {
    if (!completedCrop || !imgRef.current) {
        setError('Please select an area to crop.');
        return;
    }

    const image = imgRef.current;
    const canvas = document.createElement('canvas');
    const scaleX = image.naturalWidth / image.width;
    const scaleY = image.naturalHeight / image.height;
    
    canvas.width = completedCrop.width;
    canvas.height = completedCrop.height;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
        setError('Could not process the crop.');
        return;
    }

    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = completedCrop.width * pixelRatio;
    canvas.height = completedCrop.height * pixelRatio;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.imageSmoothingQuality = 'high';

    ctx.drawImage(
      image,
      completedCrop.x * scaleX,
      completedCrop.y * scaleY,
      completedCrop.width * scaleX,
      completedCrop.height * scaleY,
      0,
      0,
      completedCrop.width,
      completedCrop.height,
    );
    
    const croppedImageUrl = canvas.toDataURL('image/png');
    const newImageFile = dataURLtoFile(croppedImageUrl, `cropped-${Date.now()}.png`);
    addImageToHistory(newImageFile);

  }, [completedCrop, addImageToHistory]);

  const handleUndo = useCallback(() => {
    if (canUndo) {
      if (activeTab === 'guided' && guidedEditPlan && currentStepIndex > 0) {
        setCurrentStepIndex(currentStepIndex - 1);
      }
      setHistoryIndex(historyIndex - 1);
      setSelection(undefined);
      setCompletedSelection(undefined);
    }
  }, [canUndo, historyIndex, activeTab, guidedEditPlan, currentStepIndex]);
  
  const handleRedo = useCallback(() => {
    if (canRedo) {
       if (activeTab === 'guided' && guidedEditPlan && currentStepIndex < guidedEditPlan.length) {
          setCurrentStepIndex(currentStepIndex + 1);
      }
      setHistoryIndex(historyIndex + 1);
      setSelection(undefined);
      setCompletedSelection(undefined);
    }
  }, [canRedo, historyIndex, activeTab, guidedEditPlan]);

  const handleReset = useCallback(() => {
    if (history.length > 0) {
      setHistoryIndex(0);
      setError(null);
      setSelection(undefined);
      setCompletedSelection(undefined);
      if (activeTab === 'guided' && guidedEditPlan) {
          setCurrentStepIndex(0);
      }
    }
  }, [history, activeTab, guidedEditPlan]);

  const handleUploadNew = useCallback(() => {
      setHistory([]);
      setHistoryIndex(-1);
      setError(null);
      setPrompt('');
      setSelection(undefined);
      setCompletedSelection(undefined);
      setComplexPrompt(USER_PROVIDED_PROMPT);
      setGuidedEditPlan(null);
      setCurrentStepIndex(0);
  }, []);

  const handleDownload = useCallback(() => {
      if (currentImage) {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(currentImage);
          link.download = `edited-${currentImage.name}`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(link.href);
      }
  }, [currentImage]);
  
  const handleFileSelect = (files: FileList | null) => {
    if (files && files[0]) {
      handleImageUpload(files[0]);
    }
  };

  const tabs: { id: Tab, name: string, icon?: React.ReactNode, tooltip: string }[] = [
    { id: 'guided', name: 'Guided Edit', icon: <BullseyeIcon className="w-5 h-5 mr-2" />, tooltip: 'Break down complex edits into guided, step-by-step actions.' },
    { id: 'retouch', name: 'Retouch', tooltip: 'Make precise, localized edits by clicking on the image.' },
    { id: 'enhance', name: 'Enhance', tooltip: 'Apply one-click AI improvements like upscaling or background removal.' },
    { id: 'crop', name: 'Crop', tooltip: 'Trim the image to your desired size or aspect ratio.' },
    { id: 'adjust', name: 'Adjust', tooltip: 'Apply global changes like lighting, color, or background blurs.' },
    { id: 'filters', name: 'Filters', tooltip: 'Apply creative, artistic styles to your entire image.' },
  ];

  const handleTabChange = (tabId: Tab) => {
      setActiveTab(tabId);
      setSelection(undefined);
      setCompletedSelection(undefined);
  };

  const renderContent = () => {
    if (error) {
       return (
           <div className="text-center animate-fade-in bg-red-500/10 border border-red-500/20 p-8 rounded-lg max-w-2xl mx-auto flex flex-col items-center gap-4">
            <h2 className="text-2xl font-bold text-red-300">An Error Occurred</h2>
            <p className="text-md text-red-400">{error}</p>
            <button
                onClick={() => setError(null)}
                className="bg-red-500 hover:bg-red-600 text-white font-bold py-2 px-6 rounded-lg text-md transition-colors"
              >
                Try Again
            </button>
          </div>
        );
    }
    
    if (!currentImageUrl || !originalImageUrl) {
      return <StartScreen onFileSelect={handleFileSelect} />;
    }
    
    const isSelectionMode = activeTab === 'retouch' || activeTab === 'guided';

    const imageDisplay = (
      <ReactCompareSlider
          key={`${originalImageUrl}-${currentImageUrl}`}
          itemOne={<ReactCompareSliderImage src={originalImageUrl} alt="Original" />}
          itemTwo={<ReactCompareSliderImage src={currentImageUrl} alt="Current" />}
          className={`w-full h-auto object-contain max-h-[60vh] rounded-xl overflow-hidden [&>*:first-child]:object-contain [&>*:first-child]:max-h-[60vh]`}
      />
    );

    const imageForSelection = (
        <img
            ref={imgRef}
            src={currentImageUrl}
            alt="Select an area to edit"
            className="w-full h-auto object-contain max-h-[60vh] rounded-xl"
        />
    );
    
    const imageForCrop = (
      <img 
        ref={imgRef}
        key={`crop-${currentImageUrl}`}
        src={currentImageUrl} 
        alt="Crop this image"
        className="w-full h-auto object-contain max-h-[60vh] rounded-xl"
      />
    );


    return (
      <div className="w-full max-w-4xl mx-auto flex flex-col items-center gap-6 animate-fade-in">
        {confirmationMessage && (
            <div className="w-full bg-green-500/20 border border-green-400/30 text-green-300 p-4 rounded-lg text-center font-semibold animate-fade-in transition-all duration-300" role="alert">
                {confirmationMessage}
            </div>
        )}
        <div className="relative w-full shadow-2xl rounded-xl overflow-hidden bg-black/20">
            {isLoading && (
                <div className="absolute inset-0 bg-black/70 z-30 flex flex-col items-center justify-center gap-4 animate-fade-in">
                    <Spinner />
                    <p className="text-gray-300">AI is working its magic...</p>
                </div>
            )}
            
            {activeTab === 'crop' ? (
              <ReactCrop 
                crop={crop} 
                onChange={c => setCrop(c)} 
                onComplete={c => setCompletedCrop(c)}
                aspect={aspect}
                className="max-h-[60vh]"
              >
                {imageForCrop}
              </ReactCrop>
            ) : isSelectionMode ? (
              <ReactCrop 
                crop={selection} 
                onChange={c => setSelection(c)} 
                onComplete={c => setCompletedSelection(c)}
                className="max-h-[60vh]"
              >
                {imageForSelection}
              </ReactCrop>
            ) : imageDisplay }
        </div>
        
        <div className="w-full bg-gray-800/80 border border-gray-700/80 rounded-lg p-2 flex items-center justify-center gap-1 flex-wrap backdrop-blur-sm">
            {tabs.map(tab => (
                 <button
                    key={tab.id}
                    onClick={() => handleTabChange(tab.id)}
                    title={tab.tooltip}
                    className={`flex-grow capitalize font-semibold py-3 px-4 rounded-md transition-all duration-200 text-base flex items-center justify-center ${
                        activeTab === tab.id 
                        ? 'bg-gradient-to-br from-blue-500 to-cyan-400 text-white shadow-lg shadow-cyan-500/40' 
                        : 'text-gray-300 hover:text-white hover:bg-white/10'
                    }`}
                >
                    {tab.icon}
                    {tab.name}
                </button>
            ))}
        </div>
        
        <div className="w-full">
            {activeTab === 'guided' && (
                <GuidedEditPanel
                    complexPrompt={complexPrompt}
                    setComplexPrompt={setComplexPrompt}
                    onPlanEdits={handlePlanEdits}
                    plan={guidedEditPlan}
                    currentStepIndex={currentStepIndex}
                    onApplyStep={handleApplyGuidedStep}
                    isLoading={isLoading}
                    isSelectionMade={!!completedSelection?.width}
                    error={error}
                />
            )}
            {activeTab === 'retouch' && (
                <div className="flex flex-col items-center gap-4">
                    <p className="text-md text-gray-400">
                        {completedSelection?.width ? 'Great! Now describe the edit for the selected area.' : 'Click and drag on the image to select an area to edit.'}
                    </p>
                    <form onSubmit={(e) => { e.preventDefault(); handleGenerate(); }} className="w-full flex items-center gap-2">
                        <input
                            type="text"
                            value={prompt}
                            onChange={(e) => setPrompt(e.target.value)}
                            placeholder={completedSelection?.width ? "e.g., 'change my shirt color to blue'" : "First select an area on the image"}
                            title="Describe the edit you want to make at the selected point (e.g., 'remove the scar')."
                            className="flex-grow bg-gray-800 border border-gray-700 text-gray-200 rounded-lg p-5 text-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition w-full disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={isLoading || !completedSelection?.width}
                        />
                        <button 
                            type="submit"
                            title="Generates the described edit on the image at the point you selected."
                            className="bg-gradient-to-br from-blue-600 to-blue-500 text-white font-bold py-5 px-8 text-lg rounded-lg transition-all duration-300 ease-in-out shadow-lg shadow-blue-500/20 hover:shadow-xl hover:shadow-blue-500/40 hover:-translate-y-px active:scale-95 active:shadow-inner disabled:from-blue-800 disabled:to-blue-700 disabled:shadow-none disabled:cursor-not-allowed disabled:transform-none"
                            disabled={isLoading || !prompt.trim() || !completedSelection?.width}
                        >
                            Generate
                        </button>
                    </form>
                </div>
            )}
            {activeTab === 'enhance' && <EnhancePanel onApplyEnhancement={handleApplyEnhancement} isLoading={isLoading} />}
            {activeTab === 'crop' && <CropPanel onApplyCrop={handleApplyCrop} onSetAspect={setAspect} isLoading={isLoading} isCropping={!!completedCrop?.width && completedCrop.width > 0} />}
            {activeTab === 'adjust' && <AdjustmentPanel onApplyAdjustment={handleApplyAdjustment} isLoading={isLoading} />}
            {activeTab === 'filters' && <FilterPanel onApplyFilter={handleApplyFilter} isLoading={isLoading} />}
        </div>
        
        <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <button 
                onClick={handleUndo}
                disabled={!canUndo}
                className="flex items-center justify-center text-center bg-white/10 border border-white/20 text-gray-200 font-semibold py-3 px-5 rounded-md transition-all duration-200 ease-in-out hover:bg-white/20 hover:border-white/30 active:scale-95 text-base disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-white/5"
                aria-label="Undo last action"
                title="Undo the last action you performed."
            >
                <UndoIcon className="w-5 h-5 mr-2" />
                Undo
            </button>
            <button 
                onClick={handleRedo}
                disabled={!canRedo}
                className="flex items-center justify-center text-center bg-white/10 border border-white/20 text-gray-200 font-semibold py-3 px-5 rounded-md transition-all duration-200 ease-in-out hover:bg-white/20 hover:border-white/30 active:scale-95 text-base disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-white/5"
                aria-label="Redo last action"
                title="Redo the last action you undid."
            >
                <RedoIcon className="w-5 h-5 mr-2" />
                Redo
            </button>
            
            <div className="h-6 w-px bg-gray-600 mx-1 hidden sm:block"></div>

            <button 
                onClick={handleReset}
                disabled={!canUndo}
                className="text-center bg-transparent border border-white/20 text-gray-200 font-semibold py-3 px-5 rounded-md transition-all duration-200 ease-in-out hover:bg-white/10 hover:border-white/30 active:scale-95 text-base disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-transparent"
                title="Revert all changes and go back to the original uploaded image."
              >
                Reset
            </button>
            <button 
                onClick={handleUploadNew}
                className="text-center bg-white/10 border border-white/20 text-gray-200 font-semibold py-3 px-5 rounded-md transition-all duration-200 ease-in-out hover:bg-white/20 hover:border-white/30 active:scale-95 text-base"
                title="Discard all changes and start over with a brand new image."
            >
                Upload New
            </button>

            <button 
                onClick={handleDownload}
                className="flex-grow sm:flex-grow-0 ml-auto bg-gradient-to-br from-green-600 to-green-500 text-white font-bold py-3 px-5 rounded-md transition-all duration-300 ease-in-out shadow-lg shadow-green-500/20 hover:shadow-xl hover:shadow-green-500/40 hover:-translate-y-px active:scale-95 active:shadow-inner text-base"
                title="Download the current version of your image to your computer."
            >
                Download Image
            </button>
        </div>
      </div>
    );
  };
  
  return (
    <div className="min-h-screen text-gray-100 flex flex-col">
      <Header />
      <main className={`flex-grow w-full max-w-[1600px] mx-auto p-4 md:p-8 flex justify-center ${currentImage ? 'items-start' : 'items-center'}`}>
        {renderContent()}
      </main>
    </div>
  );
};

export default App;
