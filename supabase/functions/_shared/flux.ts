// ComfyUI API-format workflow for FLUX.1 [schnell] (4 steps, fp8 weights), matching
// the model files baked into runpod/worker-comfyui:<version>-flux1-schnell.
export function fluxSchnellWorkflow(prompt: string, seed: number, width: number, height: number) {
  return {
    "5": { class_type: "EmptyLatentImage", inputs: { width, height, batch_size: 1 } },
    "6": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["11", 0] } },
    "8": { class_type: "VAEDecode", inputs: { samples: ["13", 0], vae: ["10", 0] } },
    "9": { class_type: "SaveImage", inputs: { filename_prefix: "gnei", images: ["8", 0] } },
    "10": { class_type: "VAELoader", inputs: { vae_name: "ae.safetensors" } },
    "11": { class_type: "DualCLIPLoader", inputs: { clip_name1: "t5xxl_fp8_e4m3fn.safetensors", clip_name2: "clip_l.safetensors", type: "flux" } },
    "12": { class_type: "UNETLoader", inputs: { unet_name: "flux1-schnell.safetensors", weight_dtype: "fp8_e4m3fn" } },
    "13": { class_type: "SamplerCustomAdvanced", inputs: { noise: ["25", 0], guider: ["22", 0], sampler: ["16", 0], sigmas: ["17", 0], latent_image: ["5", 0] } },
    "16": { class_type: "KSamplerSelect", inputs: { sampler_name: "euler" } },
    "17": { class_type: "BasicScheduler", inputs: { scheduler: "sgm_uniform", steps: 4, denoise: 1, model: ["12", 0] } },
    "22": { class_type: "BasicGuider", inputs: { model: ["12", 0], conditioning: ["6", 0] } },
    "25": { class_type: "RandomNoise", inputs: { noise_seed: seed } },
  };
}
