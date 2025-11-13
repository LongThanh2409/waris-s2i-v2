
import { GoogleGenAI, Type } from '@google/genai';
import type { AspectRatio } from '../types';

const PROMPT_GENERATION_MODEL = 'gemini-2.5-flash';
const IMAGE_GENERATION_MODEL = 'imagen-4.0-generate-001';

const promptSchema = {
  type: Type.OBJECT,
  properties: {
    prompts: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
        description: 'A single, descriptive prompt for generating an image based on a scene from the script.',
      },
    },
  },
  required: ['prompts'],
};

export async function generatePrompts(script: string, style: string, niche: string, apiKey: string, numberOfScenes?: number): Promise<{ prompts: string[], requestPrompt: string }> {
    if (!apiKey) throw new Error("Chưa cung cấp API key của Google Gemini.");
    const ai = new GoogleGenAI({ apiKey });
    
    const sceneInstruction = numberOfScenes && numberOfScenes > 0
        ? `2.  **Generate Prompts:** You MUST generate exactly ${numberOfScenes} prompts. Divide the script's content naturally and logically across these prompts without cutting sentences or ideas abruptly. Each prompt must represent a coherent part of the script, be detailed, and strictly adhere to the provided **Visual Style** and incorporate the **Topic/Niche** (if provided).`
        : `2.  **Generate Prompts:** For each logical scene you identify, create ONE image prompt. Each prompt MUST be detailed and strictly adhere to the provided **Visual Style** and incorporate the **Topic/Niche** (if provided).`;
    
    const requestPrompt = `System Instruction: You are an expert script analyst and creative director. Your job is to read a script, break it down into key visual moments, and generate safe, detailed prompts for a text-to-image AI.

User Request:
I have a script that needs to be visualized. Please generate a series of image prompts based on it.

**Context & Style:**
${niche ? `- **Topic/Niche:** ${niche}\n` : ''}- **Visual Style:** ${style}

**CRITICAL INSTRUCTIONS:**
1.  **Analyze and Breakdown:** Read the script and identify key visual moments or logical scenes.
${sceneInstruction}
3.  **IMPORTANT SAFETY RULE:** You MUST generate prompts that are safe and appropriate for a general audience. Do not describe or imply violence, explicit situations, or sensitive interactions, especially those involving minors, even if historically accurate. If the script contains such themes, you MUST represent them abstractly or symbolically. Focus on setting, atmosphere, and emotion. For example, to show tension, describe "long, distorted shadows in a dimly lit room" instead of a direct confrontation. Failure to follow this rule will result in an invalid response.
4.  **Output Format:** Your entire response MUST be a valid JSON object with a single key "prompts", which is an array of strings. Each string in the array is a single image prompt. Do not add any commentary, explanations, or markdown formatting around the JSON.

**Example Response:**
{
  "prompts": [
    "A lone astronaut stands on a desolate red planet, facing a swirling dust storm under a dim sun. Cinematic lighting casts long, dramatic shadows. The style is reminiscent of Denis Villeneuve's 'Dune'.",
    "Extreme close-up on the astronaut's cracked helmet visor. The glass reflects a tiny, distant blue Earth, a stark contrast to the harsh alien landscape. The image is hyperrealistic, with visible dust particles floating in the foreground."
  ]
}

**SCRIPT TO ANALYZE:**
---
${script}
---
`;

    try {
        const response = await ai.models.generateContent({
            model: PROMPT_GENERATION_MODEL,
            contents: requestPrompt,
            config: {
                responseMimeType: 'application/json',
                responseSchema: promptSchema,
            },
        });
        
        const jsonText = response.text;
        
        if (!jsonText) {
            console.error("AI response text is empty or undefined. Full response:", response);
            const finishReason = response.candidates?.[0]?.finishReason;
            let errorMessage = "AI trả về phản hồi trống. Điều này có thể xảy ra nếu kịch bản quá ngắn, mơ hồ hoặc chứa nội dung vi phạm chính sách an toàn.";

            if (finishReason === 'SAFETY') {
                errorMessage = "Kịch bản hoặc phong cách chứa nội dung vi phạm chính sách an toàn. Vui lòng sửa lại và thử lại.";
            } else if (finishReason === 'RECITATION') {
                errorMessage = "Phản hồi đã bị chặn do các vấn đề về trích dẫn. Hãy thử diễn đạt lại kịch bản của bạn.";
            } else if (finishReason && finishReason !== 'STOP') {
                errorMessage = `Việc tạo câu lệnh đã dừng đột ngột. Lý do: ${finishReason}. Vui lòng kiểm tra lại nội dung kịch bản.`;
            }
            throw new Error(errorMessage);
        }

        try {
            const result = JSON.parse(jsonText);
            if (result && Array.isArray(result.prompts)) {
                return { prompts: result.prompts, requestPrompt };
            } else {
                throw new Error('AI trả về phản hồi có cấu trúc không hợp lệ. Vui lòng thử lại.');
            }
        } catch (parseError) {
             console.error("Failed to parse AI response as JSON:", jsonText, parseError);
             throw new Error("AI trả về phản hồi không phải là JSON hợp lệ. Đây có thể là sự cố tạm thời, vui lòng thử lại.");
        }

    } catch (error) {
        console.error("Error during prompt generation:", error);
        // Re-throw specific, user-friendly errors, otherwise provide a generic one.
        if (error instanceof Error && (
            error.message.startsWith("AI trả về") ||
            error.message.startsWith("Kịch bản hoặc phong cách") ||
            error.message.startsWith("Phản hồi đã bị chặn") ||
            error.message.startsWith("Việc tạo câu lệnh đã dừng")
        )) {
            throw error;
        }
        throw new Error("Không thể tạo câu lệnh từ kịch bản do lỗi dịch vụ AI không mong muốn.");
    }
}

export async function analyzeImageStyle(imageData: { base64: string, mimeType: string }, apiKey: string): Promise<string> {
    if (!apiKey) throw new Error("Chưa cung cấp API key của Google Gemini.");
    const ai = new GoogleGenAI({ apiKey });

    const imagePart = {
        inlineData: {
            mimeType: imageData.mimeType,
            data: imageData.base64,
        },
    };
    const textPart = {
        text: "Analyze the artistic style of this image. Describe the style in a concise, comma-separated list of keywords and phrases suitable for a text-to-image AI. Focus on elements like lighting, color palette, composition, medium (e.g., photograph, oil painting), and overall mood. Do not use full sentences. Example: cinematic, dramatic lighting, high contrast, muted color palette, photorealistic, shallow depth of field, moody atmosphere.",
    };

    try {
        const response = await ai.models.generateContent({
            model: PROMPT_GENERATION_MODEL,
            contents: { parts: [imagePart, textPart] },
        });
        return response.text.trim();
    } catch (error) {
        console.error("Error analyzing image style:", error);
        throw new Error("Không thể phân tích phong cách ảnh tham khảo.");
    }
}


export async function generateImage(prompt: string, aspectRatio: AspectRatio, apiKey: string): Promise<{ base64: string | null; error: string | null; }> {
    if (!apiKey) throw new Error("Chưa cung cấp API key của Google Gemini.");
    const ai = new GoogleGenAI({ apiKey });

    try {
        const response = await ai.models.generateImages({
            model: IMAGE_GENERATION_MODEL,
            prompt: prompt,
            config: {
                numberOfImages: 1,
                outputMimeType: 'image/jpeg',
                aspectRatio: aspectRatio,
            }
        });

        if (response.generatedImages && response.generatedImages.length > 0) {
            return { base64: response.generatedImages[0].image.imageBytes, error: null };
        } else {
            return { base64: null, error: 'API không trả về hình ảnh.' };
        }
    } catch(err) {
        console.error(`Image generation failed for prompt: "${prompt}"`, err);
        const errorMessage = err instanceof Error ? err.message : JSON.stringify(err);
        
        if (errorMessage.includes("quota") || errorMessage.includes("rate limit") || errorMessage.includes("RESOURCE_EXHAUSTED")) {
            return { base64: null, error: 'Đã vượt quá giới hạn truy cập API. Vui lòng đợi và thử lại, hoặc giảm số lượng cảnh.' };
        }

        if (errorMessage.includes("API key not valid")) {
            return { base64: null, error: 'API key Google Gemini của bạn không hợp lệ. Vui lòng kiểm tra lại.' };
        }
        
        if (errorMessage.includes("sensitive words") || errorMessage.includes("Responsible AI practices") || errorMessage.includes("prompt contains sensitive words")) {
             return { base64: null, error: 'Câu lệnh này đã bị chặn vì lý do an toàn. Vui lòng thử diễn đạt lại.' };
        }
        
        return { base64: null, error: 'Tạo ảnh thất bại.' };
    }
}