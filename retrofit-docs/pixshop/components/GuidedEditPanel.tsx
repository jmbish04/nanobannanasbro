/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import Spinner from './Spinner';
import { CheckCircleIcon } from './icons';

interface Step {
    title: string;
    instructionsForUser: string;
    promptForImageModel: string;
}

interface GuidedEditPanelProps {
    complexPrompt: string;
    setComplexPrompt: (prompt: string) => void;
    onPlanEdits: () => void;
    plan: Step[] | null;
    currentStepIndex: number;
    onApplyStep: () => void;
    isLoading: boolean;
    isSelectionMade: boolean;
    error: string | null;
}

const GuidedEditPanel: React.FC<GuidedEditPanelProps> = ({
    complexPrompt,
    setComplexPrompt,
    onPlanEdits,
    plan,
    currentStepIndex,
    onApplyStep,
    isLoading,
    isSelectionMade,
    error
}) => {
    
    // Initial State: Planning
    if (!plan) {
        return (
            <div className="w-full bg-gray-800/50 border border-gray-700 rounded-lg p-6 flex flex-col gap-4 animate-fade-in backdrop-blur-sm">
                <h3 className="text-xl font-bold text-center text-gray-100">Guided Edit</h3>
                <p className="text-md text-gray-400 text-center -mt-2">Describe a complex, multi-step change, and our AI will guide you through it step-by-step.</p>
                <textarea
                    value={complexPrompt}
                    onChange={(e) => setComplexPrompt(e.target.value)}
                    placeholder="e.g., 'Enclose the patio with gray wood siding and move the door forward...'"
                    title="Describe the full series of edits you want to make."
                    className="flex-grow bg-gray-900/70 border border-gray-600 text-gray-200 rounded-lg p-4 focus:ring-2 focus:ring-blue-500 focus:outline-none transition w-full disabled:cursor-not-allowed disabled:opacity-60 text-base min-h-[150px] resize-y"
                    disabled={isLoading}
                />
                <button
                    onClick={onPlanEdits}
                    disabled={isLoading || !complexPrompt.trim()}
                    className="w-full bg-gradient-to-br from-blue-600 to-blue-500 text-white font-bold py-4 px-6 rounded-lg transition-all duration-300 ease-in-out shadow-lg shadow-blue-500/20 hover:shadow-xl hover:shadow-blue-500/40 hover:-translate-y-px active:scale-95 active:shadow-inner text-lg disabled:from-blue-800 disabled:to-blue-700 disabled:shadow-none disabled:cursor-not-allowed disabled:transform-none"
                >
                    {isLoading ? <Spinner /> : 'Plan Edits'}
                </button>
            </div>
        );
    }
    
    const currentStep = plan[currentStepIndex];

    // Execution State
    return (
        <div className="w-full bg-gray-800/50 border border-gray-700 rounded-lg p-6 flex flex-col gap-6 animate-fade-in backdrop-blur-sm">
            <div>
                <h3 className="text-xl font-bold text-gray-100 mb-3">Editing Plan</h3>
                <ul className="space-y-3">
                    {plan.map((step, index) => (
                        <li key={index} className="flex items-start gap-3">
                            {index < currentStepIndex ? (
                                <CheckCircleIcon className="w-6 h-6 text-green-400 mt-1 flex-shrink-0" />
                            ) : (
                                <div className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center mt-1 ${index === currentStepIndex ? 'bg-blue-500 ring-4 ring-blue-500/30' : 'bg-gray-600'}`}>
                                    <span className="text-xs font-bold text-white">{index + 1}</span>
                                </div>
                            )}
                            <div>
                                <h4 className={`font-semibold ${index === currentStepIndex ? 'text-white' : 'text-gray-400'}`}>{step.title}</h4>
                                {index > currentStepIndex && <p className="text-sm text-gray-500">Pending</p>}
                                {index < currentStepIndex && <p className="text-sm text-green-500">Completed</p>}
                            </div>
                        </li>
                    ))}
                </ul>
            </div>
            
            <div className="border-t border-gray-700 pt-6">
                {currentStep ? (
                    <div className="flex flex-col gap-4">
                        <h3 className="text-lg font-semibold text-blue-300">Current Step: <span className="text-white font-bold">{currentStep.title}</span></h3>
                        <p className="text-gray-300 bg-black/20 p-4 rounded-md border border-gray-700">{currentStep.instructionsForUser}</p>
                        
                        <p className="text-md text-center text-yellow-400/80">
                            {isSelectionMade ? "Area selected! Ready to apply." : "Click and drag on the image to select an area."}
                        </p>

                        <button
                            onClick={onApplyStep}
                            disabled={isLoading || !isSelectionMade}
                            className="w-full bg-gradient-to-br from-green-600 to-green-500 text-white font-bold py-4 px-6 rounded-lg transition-all duration-300 ease-in-out shadow-lg shadow-green-500/20 hover:shadow-xl hover:shadow-green-500/40 hover:-translate-y-px active:scale-95 active:shadow-inner text-lg disabled:from-green-800 disabled:to-green-700 disabled:shadow-none disabled:cursor-not-allowed disabled:transform-none"
                        >
                            {isLoading ? <Spinner/> : `Apply Step ${currentStepIndex + 1} of ${plan.length}`}
                        </button>
                    </div>
                ) : (
                     <div className="text-center py-8 flex flex-col items-center gap-4">
                        <CheckCircleIcon className="w-16 h-16 text-green-400" />
                        <h3 className="text-2xl font-bold text-white">All Edits Complete!</h3>
                        <p className="text-gray-400">You've successfully applied all steps in the plan.</p>
                     </div>
                )}
            </div>
        </div>
    );
};

export default GuidedEditPanel;
