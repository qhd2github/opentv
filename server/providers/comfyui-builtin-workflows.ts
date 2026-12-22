/**
 * ComfyUI workflows that OpenTV keeps available on a connected remote server.
 *
 * The synced-workflow importer only understands UI-format graphs. Keeping these
 * graphs in code avoids a separate packaging step for the desktop sidecar.
 */
export interface BuiltinComfyWorkflow {
  /** Path relative to ComfyUI's userdata/workflows directory. */
  path: string;
  /** Human-readable label used in logs. */
  label: string;
  /** ComfyUI UI-format workflow JSON. */
  workflow: unknown;
}

export const BUILTIN_COMFY_WORKFLOWS: readonly BuiltinComfyWorkflow[] = [
  {
    path: 'OpenTV/OpenTV-Keyframe-MultiRef-Qwen-Image-Edit-2511.json',
    label: 'Qwen-Image-Edit-2511 multi-reference keyframe',
    workflow:     {
      "id": "opentv-qwen-image-edit-2511-multi-ref",
      "revision": 0,
      "last_node_id": 18,
      "last_link_id": 23,
      "nodes": [
        {
          "id": 1,
          "type": "UNETLoader",
          "title": "Qwen Image Edit 2511 (fp8 mixed)",
          "pos": [
            0,
            0
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 0,
          "mode": 0,
          "inputs": [
            {
              "name": "unet_name",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "unet_name"
              }
            },
            {
              "name": "weight_dtype",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "weight_dtype"
              }
            }
          ],
          "outputs": [
            {
              "name": "MODEL",
              "type": "MODEL",
              "slot_index": 0,
              "links": [
                1
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "UNETLoader"
          },
          "widgets_values": [
            "qwen/qwen_image_edit_2511_fp8mixed.safetensors",
            "default"
          ]
        },
        {
          "id": 2,
          "type": "LoraLoaderModelOnly",
          "title": "Qwen 2511 Lightning 8-step",
          "pos": [
            340,
            0
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 1,
          "mode": 0,
          "inputs": [
            {
              "name": "model",
              "type": "MODEL",
              "link": 1
            },
            {
              "name": "lora_name",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "lora_name"
              }
            },
            {
              "name": "strength_model",
              "type": "FLOAT",
              "link": null,
              "widget": {
                "name": "strength_model"
              }
            }
          ],
          "outputs": [
            {
              "name": "MODEL",
              "type": "MODEL",
              "slot_index": 0,
              "links": [
                2
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "LoraLoaderModelOnly"
          },
          "widgets_values": [
            "Qwen/Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors",
            1
          ]
        },
        {
          "id": 3,
          "type": "ModelSamplingAuraFlow",
          "title": "Flow sampling shift 3",
          "pos": [
            680,
            0
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 2,
          "mode": 0,
          "inputs": [
            {
              "name": "model",
              "type": "MODEL",
              "link": 2
            },
            {
              "name": "shift",
              "type": "FLOAT",
              "link": null,
              "widget": {
                "name": "shift"
              }
            },
            {
              "name": "sampling",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "sampling"
              }
            }
          ],
          "outputs": [
            {
              "name": "MODEL",
              "type": "MODEL",
              "slot_index": 0,
              "links": [
                3
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "ModelSamplingAuraFlow"
          },
          "widgets_values": [
            3,
            "flow"
          ]
        },
        {
          "id": 4,
          "type": "CFGNorm",
          "title": "CFG norm",
          "pos": [
            1020,
            0
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 3,
          "mode": 0,
          "inputs": [
            {
              "name": "model",
              "type": "MODEL",
              "link": 3
            },
            {
              "name": "strength",
              "type": "FLOAT",
              "link": null,
              "widget": {
                "name": "strength"
              }
            },
            {
              "name": "pre_cfg",
              "type": "BOOLEAN",
              "link": null,
              "widget": {
                "name": "pre_cfg"
              }
            }
          ],
          "outputs": [
            {
              "name": "patched_model",
              "type": "MODEL",
              "slot_index": 0,
              "links": [
                17
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "CFGNorm"
          },
          "widgets_values": [
            1,
            false
          ]
        },
        {
          "id": 5,
          "type": "CLIPLoader",
          "title": "Qwen 2.5 VL 7B text encoder",
          "pos": [
            0,
            260
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 4,
          "mode": 0,
          "inputs": [
            {
              "name": "clip_name",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "clip_name"
              }
            },
            {
              "name": "type",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "type"
              }
            },
            {
              "name": "device",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "device"
              }
            }
          ],
          "outputs": [
            {
              "name": "CLIP",
              "type": "CLIP",
              "slot_index": 0,
              "links": [
                7,
                12
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "CLIPLoader"
          },
          "widgets_values": [
            "qwen_2.5_vl_7b_fp8_scaled.safetensors",
            "qwen_image",
            "default"
          ]
        },
        {
          "id": 6,
          "type": "VAELoader",
          "title": "Qwen Image VAE",
          "pos": [
            340,
            260
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 5,
          "mode": 0,
          "inputs": [
            {
              "name": "vae_name",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "vae_name"
              }
            }
          ],
          "outputs": [
            {
              "name": "VAE",
              "type": "VAE",
              "slot_index": 0,
              "links": [
                8,
                13,
                16,
                22
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "VAELoader"
          },
          "widgets_values": [
            "qwen_image_vae.safetensors"
          ]
        },
        {
          "id": 7,
          "type": "LoadImage",
          "title": "Reference 1 - frame/aspect anchor",
          "pos": [
            0,
            480
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 6,
          "mode": 0,
          "inputs": [
            {
              "name": "image",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "image"
              }
            }
          ],
          "outputs": [
            {
              "name": "IMAGE",
              "type": "IMAGE",
              "slot_index": 0,
              "links": [
                4
              ]
            },
            {
              "name": "MASK",
              "type": "MASK",
              "slot_index": 1,
              "links": []
            }
          ],
          "properties": {
            "Node name for S&R": "LoadImage"
          },
          "widgets_values": [
            "123.png",
            "image"
          ]
        },
        {
          "id": 8,
          "type": "LoadImage",
          "title": "Reference 2 - character",
          "pos": [
            0,
            760
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 7,
          "mode": 0,
          "inputs": [
            {
              "name": "image",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "image"
              }
            }
          ],
          "outputs": [
            {
              "name": "IMAGE",
              "type": "IMAGE",
              "slot_index": 0,
              "links": [
                5
              ]
            },
            {
              "name": "MASK",
              "type": "MASK",
              "slot_index": 1,
              "links": []
            }
          ],
          "properties": {
            "Node name for S&R": "LoadImage"
          },
          "widgets_values": [
            "123.png",
            "image"
          ]
        },
        {
          "id": 9,
          "type": "LoadImage",
          "title": "Reference 3 - prop/scene",
          "pos": [
            0,
            1040
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 8,
          "mode": 0,
          "inputs": [
            {
              "name": "image",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "image"
              }
            }
          ],
          "outputs": [
            {
              "name": "IMAGE",
              "type": "IMAGE",
              "slot_index": 0,
              "links": [
                6
              ]
            },
            {
              "name": "MASK",
              "type": "MASK",
              "slot_index": 1,
              "links": []
            }
          ],
          "properties": {
            "Node name for S&R": "LoadImage"
          },
          "widgets_values": [
            "123.png",
            "image"
          ]
        },
        {
          "id": 10,
          "type": "ImageScaleToTotalPixels",
          "title": "Scale reference 1",
          "pos": [
            360,
            480
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 9,
          "mode": 0,
          "inputs": [
            {
              "name": "image",
              "type": "IMAGE",
              "link": 4
            },
            {
              "name": "upscale_method",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "upscale_method"
              }
            },
            {
              "name": "megapixels",
              "type": "FLOAT",
              "link": null,
              "widget": {
                "name": "megapixels"
              }
            },
            {
              "name": "resolution_steps",
              "type": "INT",
              "link": null,
              "widget": {
                "name": "resolution_steps"
              }
            }
          ],
          "outputs": [
            {
              "name": "IMAGE",
              "type": "IMAGE",
              "slot_index": 0,
              "links": [
                9,
                14,
                15
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "ImageScaleToTotalPixels"
          },
          "widgets_values": [
            "lanczos",
            1,
            1
          ]
        },
        {
          "id": 11,
          "type": "ImageScaleToTotalPixels",
          "title": "Scale reference 2",
          "pos": [
            360,
            760
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 10,
          "mode": 0,
          "inputs": [
            {
              "name": "image",
              "type": "IMAGE",
              "link": 5
            },
            {
              "name": "upscale_method",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "upscale_method"
              }
            },
            {
              "name": "megapixels",
              "type": "FLOAT",
              "link": null,
              "widget": {
                "name": "megapixels"
              }
            },
            {
              "name": "resolution_steps",
              "type": "INT",
              "link": null,
              "widget": {
                "name": "resolution_steps"
              }
            }
          ],
          "outputs": [
            {
              "name": "IMAGE",
              "type": "IMAGE",
              "slot_index": 0,
              "links": [
                10
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "ImageScaleToTotalPixels"
          },
          "widgets_values": [
            "lanczos",
            1,
            1
          ]
        },
        {
          "id": 12,
          "type": "ImageScaleToTotalPixels",
          "title": "Scale reference 3",
          "pos": [
            360,
            1040
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 11,
          "mode": 0,
          "inputs": [
            {
              "name": "image",
              "type": "IMAGE",
              "link": 6
            },
            {
              "name": "upscale_method",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "upscale_method"
              }
            },
            {
              "name": "megapixels",
              "type": "FLOAT",
              "link": null,
              "widget": {
                "name": "megapixels"
              }
            },
            {
              "name": "resolution_steps",
              "type": "INT",
              "link": null,
              "widget": {
                "name": "resolution_steps"
              }
            }
          ],
          "outputs": [
            {
              "name": "IMAGE",
              "type": "IMAGE",
              "slot_index": 0,
              "links": [
                11
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "ImageScaleToTotalPixels"
          },
          "widgets_values": [
            "lanczos",
            1,
            1
          ]
        },
        {
          "id": 13,
          "type": "TextEncodeQwenImageEditPlus",
          "title": "Positive - prompt + 3 references",
          "pos": [
            760,
            480
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 12,
          "mode": 0,
          "inputs": [
            {
              "name": "clip",
              "type": "CLIP",
              "link": 7
            },
            {
              "name": "prompt",
              "type": "STRING",
              "link": null,
              "widget": {
                "name": "prompt"
              }
            },
            {
              "name": "vae",
              "type": "VAE",
              "link": 8
            },
            {
              "name": "image1",
              "type": "IMAGE",
              "link": 9
            },
            {
              "name": "image2",
              "type": "IMAGE",
              "link": 10
            },
            {
              "name": "image3",
              "type": "IMAGE",
              "link": 11
            }
          ],
          "outputs": [
            {
              "name": "CONDITIONING",
              "type": "CONDITIONING",
              "slot_index": 0,
              "links": [
                18
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "TextEncodeQwenImageEditPlus"
          },
          "widgets_values": [
            "Combine the references into a cinematic keyframe. Keep the character identity, outfit, scene and lighting consistent with the reference images."
          ]
        },
        {
          "id": 14,
          "type": "TextEncodeQwenImageEdit",
          "title": "Negative - empty",
          "pos": [
            760,
            760
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 13,
          "mode": 0,
          "inputs": [
            {
              "name": "clip",
              "type": "CLIP",
              "link": 12
            },
            {
              "name": "prompt",
              "type": "STRING",
              "link": null,
              "widget": {
                "name": "prompt"
              }
            },
            {
              "name": "vae",
              "type": "VAE",
              "link": 13
            },
            {
              "name": "image",
              "type": "IMAGE",
              "link": 14
            }
          ],
          "outputs": [
            {
              "name": "CONDITIONING",
              "type": "CONDITIONING",
              "slot_index": 0,
              "links": [
                19
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "TextEncodeQwenImageEdit"
          },
          "widgets_values": [
            ""
          ]
        },
        {
          "id": 15,
          "type": "VAEEncode",
          "title": "Latent anchor from reference 1",
          "pos": [
            1080,
            760
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 14,
          "mode": 0,
          "inputs": [
            {
              "name": "pixels",
              "type": "IMAGE",
              "link": 15
            },
            {
              "name": "vae",
              "type": "VAE",
              "link": 16
            }
          ],
          "outputs": [
            {
              "name": "LATENT",
              "type": "LATENT",
              "slot_index": 0,
              "links": [
                20
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "VAEEncode"
          },
          "widgets_values": []
        },
        {
          "id": 16,
          "type": "KSampler",
          "title": "Sampler - 8 steps, CFG 1.5",
          "pos": [
            1360,
            480
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 15,
          "mode": 0,
          "inputs": [
            {
              "name": "model",
              "type": "MODEL",
              "link": 17
            },
            {
              "name": "seed",
              "type": "INT",
              "link": null,
              "widget": {
                "name": "seed"
              }
            },
            {
              "name": "steps",
              "type": "INT",
              "link": null,
              "widget": {
                "name": "steps"
              }
            },
            {
              "name": "cfg",
              "type": "FLOAT",
              "link": null,
              "widget": {
                "name": "cfg"
              }
            },
            {
              "name": "sampler_name",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "sampler_name"
              }
            },
            {
              "name": "scheduler",
              "type": "COMBO",
              "link": null,
              "widget": {
                "name": "scheduler"
              }
            },
            {
              "name": "positive",
              "type": "CONDITIONING",
              "link": 18
            },
            {
              "name": "negative",
              "type": "CONDITIONING",
              "link": 19
            },
            {
              "name": "latent_image",
              "type": "LATENT",
              "link": 20
            },
            {
              "name": "denoise",
              "type": "FLOAT",
              "link": null,
              "widget": {
                "name": "denoise"
              }
            }
          ],
          "outputs": [
            {
              "name": "LATENT",
              "type": "LATENT",
              "slot_index": 0,
              "links": [
                21
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "KSampler"
          },
          "widgets_values": [
            770734994027067,
            "randomize",
            8,
            1.5,
            "euler",
            "simple",
            1
          ]
        },
        {
          "id": 17,
          "type": "VAEDecode",
          "title": "Decode",
          "pos": [
            1700,
            480
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 16,
          "mode": 0,
          "inputs": [
            {
              "name": "samples",
              "type": "LATENT",
              "link": 21
            },
            {
              "name": "vae",
              "type": "VAE",
              "link": 22
            }
          ],
          "outputs": [
            {
              "name": "IMAGE",
              "type": "IMAGE",
              "slot_index": 0,
              "links": [
                23
              ]
            }
          ],
          "properties": {
            "Node name for S&R": "VAEDecode"
          },
          "widgets_values": []
        },
        {
          "id": 18,
          "type": "SaveImage",
          "title": "Save keyframe",
          "pos": [
            2000,
            480
          ],
          "size": [
            260,
            100
          ],
          "flags": {},
          "order": 17,
          "mode": 0,
          "inputs": [
            {
              "name": "images",
              "type": "IMAGE",
              "link": 23
            },
            {
              "name": "filename_prefix",
              "type": "STRING",
              "link": null,
              "widget": {
                "name": "filename_prefix"
              }
            }
          ],
          "outputs": [
            {
              "name": "images",
              "type": "IMAGE",
              "slot_index": 0,
              "links": []
            }
          ],
          "properties": {
            "Node name for S&R": "SaveImage"
          },
          "widgets_values": [
            "OpenTV/keyframe"
          ]
        }
      ],
      "links": [
        [
          1,
          1,
          0,
          2,
          0,
          "MODEL"
        ],
        [
          2,
          2,
          0,
          3,
          0,
          "MODEL"
        ],
        [
          3,
          3,
          0,
          4,
          0,
          "MODEL"
        ],
        [
          4,
          7,
          0,
          10,
          0,
          "IMAGE"
        ],
        [
          5,
          8,
          0,
          11,
          0,
          "IMAGE"
        ],
        [
          6,
          9,
          0,
          12,
          0,
          "IMAGE"
        ],
        [
          7,
          5,
          0,
          13,
          0,
          "CLIP"
        ],
        [
          8,
          6,
          0,
          13,
          2,
          "VAE"
        ],
        [
          9,
          10,
          0,
          13,
          3,
          "IMAGE"
        ],
        [
          10,
          11,
          0,
          13,
          4,
          "IMAGE"
        ],
        [
          11,
          12,
          0,
          13,
          5,
          "IMAGE"
        ],
        [
          12,
          5,
          0,
          14,
          0,
          "CLIP"
        ],
        [
          13,
          6,
          0,
          14,
          2,
          "VAE"
        ],
        [
          14,
          10,
          0,
          14,
          3,
          "IMAGE"
        ],
        [
          15,
          10,
          0,
          15,
          0,
          "IMAGE"
        ],
        [
          16,
          6,
          0,
          15,
          1,
          "VAE"
        ],
        [
          17,
          4,
          0,
          16,
          0,
          "MODEL"
        ],
        [
          18,
          13,
          0,
          16,
          6,
          "CONDITIONING"
        ],
        [
          19,
          14,
          0,
          16,
          7,
          "CONDITIONING"
        ],
        [
          20,
          15,
          0,
          16,
          8,
          "LATENT"
        ],
        [
          21,
          16,
          0,
          17,
          0,
          "LATENT"
        ],
        [
          22,
          6,
          0,
          17,
          1,
          "VAE"
        ],
        [
          23,
          17,
          0,
          18,
          0,
          "IMAGE"
        ]
      ],
      "groups": [],
      "config": {},
      "extra": {
        "ds": {
          "scale": 0.7,
          "offset": [
            0,
            0
          ]
        }
      },
      "version": 0.4
    },
  },
  {
    path: 'OpenTV/OpenTV-Keyframe-MultiRef-Qwen-Image-2.1.json',
    label: 'Qwen-Image-2.1 multi-reference keyframe',
    workflow:       {
        "id": "opentv-qwen-image-21-multi-ref",
        "revision": 0,
        "last_node_id": 19,
        "last_link_id": 21,
        "nodes": [
          {
            "id": 1,
            "type": "UNETLoader",
            "title": "Qwen Image 2.1 bf16",
            "pos": [
              0,
              0
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 0,
            "mode": 0,
            "inputs": [
              {
                "name": "unet_name",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "unet_name"
                }
              },
              {
                "name": "weight_dtype",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "weight_dtype"
                }
              }
            ],
            "outputs": [
              {
                "name": "MODEL",
                "type": "MODEL",
                "slot_index": 0,
                "links": [
                  13
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "UNETLoader"
            },
            "widgets_values": [
              "qwen/qwen_image_2.1_bf16.safetensors",
              "default"
            ]
          },
          {
            "id": 2,
            "type": "CLIPLoader",
            "title": "Qwen3 VL 8B text encoder",
            "pos": [
              0,
              200
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 1,
            "mode": 0,
            "inputs": [
              {
                "name": "clip_name",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "clip_name"
                }
              },
              {
                "name": "type",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "type"
                }
              },
              {
                "name": "device",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "device"
                }
              }
            ],
            "outputs": [
              {
                "name": "CLIP",
                "type": "CLIP",
                "slot_index": 0,
                "links": [
                  1
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "CLIPLoader"
            },
            "widgets_values": [
              "qwen3vl_8b_bf16.safetensors",
              "qwen_image",
              "default"
            ]
          },
          {
            "id": 3,
            "type": "VAELoader",
            "title": "Qwen Image 2.1 VAE",
            "pos": [
              0,
              400
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 2,
            "mode": 0,
            "inputs": [
              {
                "name": "vae_name",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "vae_name"
                }
              }
            ],
            "outputs": [
              {
                "name": "VAE",
                "type": "VAE",
                "slot_index": 0,
                "links": [
                  2,
                  20
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "VAELoader"
            },
            "widgets_values": [
              "qwen_image_2.1_vae_bf16.safetensors"
            ]
          },
          {
            "id": 4,
            "type": "LoadImage",
            "title": "Reference 1 (frame/aspect anchor)",
            "pos": [
              0,
              600
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 3,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  3
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 5,
            "type": "LoadImage",
            "title": "Reference 2 (character)",
            "pos": [
              0,
              820
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 4,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  4
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 6,
            "type": "LoadImage",
            "title": "Reference 3",
            "pos": [
              0,
              1040
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 5,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  5
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 7,
            "type": "LoadImage",
            "title": "Reference 4",
            "pos": [
              0,
              1260
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 6,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  6
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 8,
            "type": "LoadImage",
            "title": "Reference 5",
            "pos": [
              0,
              1480
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 7,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  7
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 9,
            "type": "LoadImage",
            "title": "Reference 6",
            "pos": [
              0,
              1700
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 8,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  8
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 10,
            "type": "LoadImage",
            "title": "Reference 7",
            "pos": [
              0,
              1920
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 9,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  9
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 11,
            "type": "LoadImage",
            "title": "Reference 8",
            "pos": [
              0,
              2140
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 10,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  10
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 12,
            "type": "LoadImage",
            "title": "Reference 9",
            "pos": [
              0,
              2360
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 11,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  11
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 13,
            "type": "LoadImage",
            "title": "Reference 10",
            "pos": [
              0,
              2580
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 12,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  12
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 14,
            "type": "TextEncodeQwenImage21",
            "title": "Qwen 2.1 prompt + references (1-10)",
            "pos": [
              640,
              600
            ],
            "size": [
              420,
              300
            ],
            "flags": {},
            "order": 13,
            "mode": 0,
            "inputs": [
              {
                "name": "clip",
                "type": "CLIP",
                "link": 1
              },
              {
                "name": "prompt",
                "type": "STRING",
                "link": null,
                "widget": {
                  "name": "prompt"
                }
              },
              {
                "name": "negative_prompt",
                "type": "STRING",
                "link": null,
                "widget": {
                  "name": "negative_prompt"
                }
              },
              {
                "name": "resolution",
                "type": "INT",
                "link": null,
                "widget": {
                  "name": "resolution"
                }
              },
              {
                "name": "images.image_1",
                "type": "IMAGE",
                "link": 3
              },
              {
                "name": "images.image_2",
                "type": "IMAGE",
                "link": 4
              },
              {
                "name": "images.image_3",
                "type": "IMAGE",
                "link": 5
              },
              {
                "name": "images.image_4",
                "type": "IMAGE",
                "link": 6
              },
              {
                "name": "images.image_5",
                "type": "IMAGE",
                "link": 7
              },
              {
                "name": "images.image_6",
                "type": "IMAGE",
                "link": 8
              },
              {
                "name": "images.image_7",
                "type": "IMAGE",
                "link": 9
              },
              {
                "name": "images.image_8",
                "type": "IMAGE",
                "link": 10
              },
              {
                "name": "images.image_9",
                "type": "IMAGE",
                "link": 11
              },
              {
                "name": "images.image_10",
                "type": "IMAGE",
                "link": 12
              },
              {
                "name": "vae",
                "type": "VAE",
                "link": 2
              }
            ],
            "outputs": [
              {
                "name": "positive",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  14
                ]
              },
              {
                "name": "negative",
                "type": "CONDITIONING",
                "slot_index": 1,
                "links": [
                  15
                ]
              },
              {
                "name": "latent",
                "type": "LATENT",
                "slot_index": 2,
                "links": [
                  18
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "TextEncodeQwenImage21"
            },
            "widgets_values": [
              "Combine the reference images into a cinematic keyframe. Keep character identity, outfit, scene and lighting consistent with the references.",
              "",
              1024
            ]
          },
          {
            "id": 15,
            "type": "KSamplerSelect",
            "title": "Sampler",
            "pos": [
              1120,
              0
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 14,
            "mode": 0,
            "inputs": [
              {
                "name": "sampler_name",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "sampler_name"
                }
              }
            ],
            "outputs": [
              {
                "name": "SAMPLER",
                "type": "SAMPLER",
                "slot_index": 0,
                "links": [
                  16
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "KSamplerSelect"
            },
            "widgets_values": [
              "euler"
            ]
          },
          {
            "id": 16,
            "type": "ManualSigmas",
            "title": "Qwen 2.1 sigma schedule",
            "pos": [
              1120,
              160
            ],
            "size": [
              360,
              80
            ],
            "flags": {},
            "order": 15,
            "mode": 0,
            "inputs": [
              {
                "name": "sigmas",
                "type": "STRING",
                "link": null,
                "widget": {
                  "name": "sigmas"
                }
              }
            ],
            "outputs": [
              {
                "name": "SIGMAS",
                "type": "SIGMAS",
                "slot_index": 0,
                "links": [
                  17
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ManualSigmas"
            },
            "widgets_values": [
              "1, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0"
            ]
          },
          {
            "id": 17,
            "type": "SamplerCustom",
            "title": "Sampler (Qwen 2.1)",
            "pos": [
              1120,
              360
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 16,
            "mode": 0,
            "inputs": [
              {
                "name": "model",
                "type": "MODEL",
                "link": 13
              },
              {
                "name": "add_noise",
                "type": "BOOLEAN",
                "link": null,
                "widget": {
                  "name": "add_noise"
                }
              },
              {
                "name": "noise_seed",
                "type": "INT",
                "link": null,
                "widget": {
                  "name": "noise_seed"
                }
              },
              {
                "name": "cfg",
                "type": "FLOAT",
                "link": null,
                "widget": {
                  "name": "cfg"
                }
              },
              {
                "name": "positive",
                "type": "CONDITIONING",
                "link": 14
              },
              {
                "name": "negative",
                "type": "CONDITIONING",
                "link": 15
              },
              {
                "name": "sampler",
                "type": "SAMPLER",
                "link": 16
              },
              {
                "name": "sigmas",
                "type": "SIGMAS",
                "link": 17
              },
              {
                "name": "latent_image",
                "type": "LATENT",
                "link": 18
              }
            ],
            "outputs": [
              {
                "name": "output",
                "type": "LATENT",
                "slot_index": 0,
                "links": [
                  19
                ]
              },
              {
                "name": "denoised_output",
                "type": "LATENT",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "SamplerCustom"
            },
            "widgets_values": [
              true,
              770734994027067,
              "randomize",
              1
            ]
          },
          {
            "id": 18,
            "type": "VAEDecode",
            "title": "Decode",
            "pos": [
              1480,
              360
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 17,
            "mode": 0,
            "inputs": [
              {
                "name": "samples",
                "type": "LATENT",
                "link": 19
              },
              {
                "name": "vae",
                "type": "VAE",
                "link": 20
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  21
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "VAEDecode"
            },
            "widgets_values": []
          },
          {
            "id": 19,
            "type": "SaveImage",
            "title": "Save keyframe",
            "pos": [
              1760,
              360
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 18,
            "mode": 0,
            "inputs": [
              {
                "name": "images",
                "type": "IMAGE",
                "link": 21
              },
              {
                "name": "filename_prefix",
                "type": "STRING",
                "link": null,
                "widget": {
                  "name": "filename_prefix"
                }
              }
            ],
            "outputs": [
              {
                "name": "images",
                "type": "IMAGE",
                "slot_index": 0,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "SaveImage"
            },
            "widgets_values": [
              "OpenTV/qwen21-keyframe"
            ]
          }
        ],
        "links": [
          [
            1,
            2,
            0,
            14,
            0,
            "CLIP"
          ],
          [
            2,
            3,
            0,
            14,
            14,
            "VAE"
          ],
          [
            3,
            4,
            0,
            14,
            4,
            "IMAGE"
          ],
          [
            4,
            5,
            0,
            14,
            5,
            "IMAGE"
          ],
          [
            5,
            6,
            0,
            14,
            6,
            "IMAGE"
          ],
          [
            6,
            7,
            0,
            14,
            7,
            "IMAGE"
          ],
          [
            7,
            8,
            0,
            14,
            8,
            "IMAGE"
          ],
          [
            8,
            9,
            0,
            14,
            9,
            "IMAGE"
          ],
          [
            9,
            10,
            0,
            14,
            10,
            "IMAGE"
          ],
          [
            10,
            11,
            0,
            14,
            11,
            "IMAGE"
          ],
          [
            11,
            12,
            0,
            14,
            12,
            "IMAGE"
          ],
          [
            12,
            13,
            0,
            14,
            13,
            "IMAGE"
          ],
          [
            13,
            1,
            0,
            17,
            0,
            "MODEL"
          ],
          [
            14,
            14,
            0,
            17,
            4,
            "CONDITIONING"
          ],
          [
            15,
            14,
            1,
            17,
            5,
            "CONDITIONING"
          ],
          [
            16,
            15,
            0,
            17,
            6,
            "SAMPLER"
          ],
          [
            17,
            16,
            0,
            17,
            7,
            "SIGMAS"
          ],
          [
            18,
            14,
            2,
            17,
            8,
            "LATENT"
          ],
          [
            19,
            17,
            0,
            18,
            0,
            "LATENT"
          ],
          [
            20,
            3,
            0,
            18,
            1,
            "VAE"
          ],
          [
            21,
            18,
            0,
            19,
            0,
            "IMAGE"
          ]
        ],
        "groups": [],
        "config": {},
        "extra": {
          "ds": {
            "scale": 0.6,
            "offset": [
              0,
              0
            ]
          }
        },
        "version": 0.4
      },
  },
  {
    path: 'OpenTV/OpenTV-Keyframe-MultiRef-Flux-2-Klein-9B.json',
    label: 'Flux.2 Klein 9B multi-reference keyframe',
    workflow:       {
        "id": "opentv-flux-2-klein-9b-multi-ref",
        "revision": 0,
        "last_node_id": 34,
        "last_link_id": 46,
        "nodes": [
          {
            "id": 1,
            "type": "UNETLoader",
            "title": "FLUX.2 Klein 9B (fp8)",
            "pos": [
              0,
              0
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 0,
            "mode": 0,
            "inputs": [
              {
                "name": "unet_name",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "unet_name"
                }
              },
              {
                "name": "weight_dtype",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "weight_dtype"
                }
              }
            ],
            "outputs": [
              {
                "name": "MODEL",
                "type": "MODEL",
                "slot_index": 0,
                "links": [
                  36
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "UNETLoader"
            },
            "widgets_values": [
              "flux/flux-2-klein-9b-fp8.safetensors",
              "default"
            ]
          },
          {
            "id": 2,
            "type": "CLIPLoader",
            "title": "Qwen3 8B (flux2)",
            "pos": [
              0,
              200
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 1,
            "mode": 0,
            "inputs": [
              {
                "name": "clip_name",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "clip_name"
                }
              },
              {
                "name": "type",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "type"
                }
              },
              {
                "name": "device",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "device"
                }
              }
            ],
            "outputs": [
              {
                "name": "CLIP",
                "type": "CLIP",
                "slot_index": 0,
                "links": [
                  18
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "CLIPLoader"
            },
            "widgets_values": [
              "qwen_3_8b_fp8mixed.safetensors",
              "flux2",
              "default"
            ]
          },
          {
            "id": 3,
            "type": "VAELoader",
            "title": "Flux2 VAE",
            "pos": [
              0,
              400
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 2,
            "mode": 0,
            "inputs": [
              {
                "name": "vae_name",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "vae_name"
                }
              }
            ],
            "outputs": [
              {
                "name": "VAE",
                "type": "VAE",
                "slot_index": 0,
                "links": [
                  6,
                  8,
                  10,
                  12,
                  45
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "VAELoader"
            },
            "widgets_values": [
              "flux2-vae.safetensors"
            ]
          },
          {
            "id": 4,
            "type": "LoadImage",
            "title": "Reference 1 (frame/aspect anchor)",
            "pos": [
              0,
              600
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 3,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  1
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 5,
            "type": "LoadImage",
            "title": "Reference 2",
            "pos": [
              0,
              820
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 4,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  2
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 6,
            "type": "LoadImage",
            "title": "Reference 3",
            "pos": [
              0,
              1040
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 5,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  3
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 7,
            "type": "LoadImage",
            "title": "Reference 4",
            "pos": [
              0,
              1260
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 6,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "image"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  4
                ]
              },
              {
                "name": "MASK",
                "type": "MASK",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "LoadImage"
            },
            "widgets_values": [
              "123.png",
              "image"
            ]
          },
          {
            "id": 8,
            "type": "ImageScaleToTotalPixels",
            "title": "Scale reference 1",
            "pos": [
              360,
              600
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 7,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "IMAGE",
                "link": 1
              },
              {
                "name": "upscale_method",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "upscale_method"
                }
              },
              {
                "name": "megapixels",
                "type": "FLOAT",
                "link": null,
                "widget": {
                  "name": "megapixels"
                }
              },
              {
                "name": "resolution_steps",
                "type": "INT",
                "link": null,
                "widget": {
                  "name": "resolution_steps"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  5,
                  13
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ImageScaleToTotalPixels"
            },
            "widgets_values": [
              "nearest-exact",
              1,
              1
            ]
          },
          {
            "id": 9,
            "type": "ImageScaleToTotalPixels",
            "title": "Scale reference 2",
            "pos": [
              360,
              820
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 8,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "IMAGE",
                "link": 2
              },
              {
                "name": "upscale_method",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "upscale_method"
                }
              },
              {
                "name": "megapixels",
                "type": "FLOAT",
                "link": null,
                "widget": {
                  "name": "megapixels"
                }
              },
              {
                "name": "resolution_steps",
                "type": "INT",
                "link": null,
                "widget": {
                  "name": "resolution_steps"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  7
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ImageScaleToTotalPixels"
            },
            "widgets_values": [
              "nearest-exact",
              1,
              1
            ]
          },
          {
            "id": 10,
            "type": "ImageScaleToTotalPixels",
            "title": "Scale reference 3",
            "pos": [
              360,
              1040
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 9,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "IMAGE",
                "link": 3
              },
              {
                "name": "upscale_method",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "upscale_method"
                }
              },
              {
                "name": "megapixels",
                "type": "FLOAT",
                "link": null,
                "widget": {
                  "name": "megapixels"
                }
              },
              {
                "name": "resolution_steps",
                "type": "INT",
                "link": null,
                "widget": {
                  "name": "resolution_steps"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  9
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ImageScaleToTotalPixels"
            },
            "widgets_values": [
              "nearest-exact",
              1,
              1
            ]
          },
          {
            "id": 11,
            "type": "ImageScaleToTotalPixels",
            "title": "Scale reference 4",
            "pos": [
              360,
              1260
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 10,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "IMAGE",
                "link": 4
              },
              {
                "name": "upscale_method",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "upscale_method"
                }
              },
              {
                "name": "megapixels",
                "type": "FLOAT",
                "link": null,
                "widget": {
                  "name": "megapixels"
                }
              },
              {
                "name": "resolution_steps",
                "type": "INT",
                "link": null,
                "widget": {
                  "name": "resolution_steps"
                }
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  11
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ImageScaleToTotalPixels"
            },
            "widgets_values": [
              "nearest-exact",
              1,
              1
            ]
          },
          {
            "id": 12,
            "type": "VAEEncode",
            "title": "Encode reference 1",
            "pos": [
              720,
              600
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 11,
            "mode": 0,
            "inputs": [
              {
                "name": "pixels",
                "type": "IMAGE",
                "link": 5
              },
              {
                "name": "vae",
                "type": "VAE",
                "link": 6
              }
            ],
            "outputs": [
              {
                "name": "LATENT",
                "type": "LATENT",
                "slot_index": 0,
                "links": [
                  21,
                  23
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "VAEEncode"
            },
            "widgets_values": []
          },
          {
            "id": 13,
            "type": "VAEEncode",
            "title": "Encode reference 2",
            "pos": [
              720,
              820
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 12,
            "mode": 0,
            "inputs": [
              {
                "name": "pixels",
                "type": "IMAGE",
                "link": 7
              },
              {
                "name": "vae",
                "type": "VAE",
                "link": 8
              }
            ],
            "outputs": [
              {
                "name": "LATENT",
                "type": "LATENT",
                "slot_index": 0,
                "links": [
                  25,
                  27
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "VAEEncode"
            },
            "widgets_values": []
          },
          {
            "id": 14,
            "type": "VAEEncode",
            "title": "Encode reference 3",
            "pos": [
              720,
              1040
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 13,
            "mode": 0,
            "inputs": [
              {
                "name": "pixels",
                "type": "IMAGE",
                "link": 9
              },
              {
                "name": "vae",
                "type": "VAE",
                "link": 10
              }
            ],
            "outputs": [
              {
                "name": "LATENT",
                "type": "LATENT",
                "slot_index": 0,
                "links": [
                  29,
                  31
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "VAEEncode"
            },
            "widgets_values": []
          },
          {
            "id": 15,
            "type": "VAEEncode",
            "title": "Encode reference 4",
            "pos": [
              720,
              1260
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 14,
            "mode": 0,
            "inputs": [
              {
                "name": "pixels",
                "type": "IMAGE",
                "link": 11
              },
              {
                "name": "vae",
                "type": "VAE",
                "link": 12
              }
            ],
            "outputs": [
              {
                "name": "LATENT",
                "type": "LATENT",
                "slot_index": 0,
                "links": [
                  33,
                  35
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "VAEEncode"
            },
            "widgets_values": []
          },
          {
            "id": 16,
            "type": "GetImageSize",
            "title": "Size from reference 1",
            "pos": [
              360,
              1050
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 15,
            "mode": 0,
            "inputs": [
              {
                "name": "image",
                "type": "IMAGE",
                "link": 13
              }
            ],
            "outputs": [
              {
                "name": "width",
                "type": "INT",
                "slot_index": 0,
                "links": [
                  14,
                  16
                ]
              },
              {
                "name": "height",
                "type": "INT",
                "slot_index": 1,
                "links": [
                  15,
                  17
                ]
              },
              {
                "name": "batch_size",
                "type": "INT",
                "slot_index": 2,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "GetImageSize"
            },
            "widgets_values": []
          },
          {
            "id": 17,
            "type": "EmptyFlux2LatentImage",
            "title": "Empty Flux2 latent",
            "pos": [
              1080,
              0
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 16,
            "mode": 0,
            "inputs": [
              {
                "name": "width",
                "type": "INT",
                "link": 14,
                "widget": {
                  "name": "width"
                }
              },
              {
                "name": "height",
                "type": "INT",
                "link": 15,
                "widget": {
                  "name": "height"
                }
              },
              {
                "name": "batch_size",
                "type": "INT",
                "link": null,
                "widget": {
                  "name": "batch_size"
                }
              }
            ],
            "outputs": [
              {
                "name": "LATENT",
                "type": "LATENT",
                "slot_index": 0,
                "links": [
                  43
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "EmptyFlux2LatentImage"
            },
            "widgets_values": [
              1024,
              1024,
              1
            ]
          },
          {
            "id": 18,
            "type": "Flux2Scheduler",
            "title": "Flux2 scheduler (4 steps)",
            "pos": [
              1080,
              220
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 17,
            "mode": 0,
            "inputs": [
              {
                "name": "steps",
                "type": "INT",
                "link": null,
                "widget": {
                  "name": "steps"
                }
              },
              {
                "name": "width",
                "type": "INT",
                "link": 16,
                "widget": {
                  "name": "width"
                }
              },
              {
                "name": "height",
                "type": "INT",
                "link": 17,
                "widget": {
                  "name": "height"
                }
              }
            ],
            "outputs": [
              {
                "name": "SIGMAS",
                "type": "SIGMAS",
                "slot_index": 0,
                "links": [
                  42
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "Flux2Scheduler"
            },
            "widgets_values": [
              4,
              1024,
              1024
            ]
          },
          {
            "id": 19,
            "type": "CLIPTextEncode",
            "title": "Positive prompt",
            "pos": [
              1080,
              450
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 18,
            "mode": 0,
            "inputs": [
              {
                "name": "text",
                "type": "STRING",
                "link": null,
                "widget": {
                  "name": "text"
                }
              },
              {
                "name": "clip",
                "type": "CLIP",
                "link": 18
              }
            ],
            "outputs": [
              {
                "name": "CONDITIONING",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  19,
                  20
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "CLIPTextEncode"
            },
            "widgets_values": [
              "Combine the reference images into a cinematic keyframe. Keep character identity, outfit, scene and lighting consistent with the references."
            ]
          },
          {
            "id": 20,
            "type": "ConditioningZeroOut",
            "title": "Negative conditioning",
            "pos": [
              1360,
              450
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 19,
            "mode": 0,
            "inputs": [
              {
                "name": "conditioning",
                "type": "CONDITIONING",
                "link": 19
              }
            ],
            "outputs": [
              {
                "name": "CONDITIONING",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  22
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ConditioningZeroOut"
            },
            "widgets_values": []
          },
          {
            "id": 21,
            "type": "ReferenceLatent",
            "title": "Positive reference latent 1",
            "pos": [
              1360,
              600
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 20,
            "mode": 0,
            "inputs": [
              {
                "name": "conditioning",
                "type": "CONDITIONING",
                "link": 20
              },
              {
                "name": "latent",
                "type": "LATENT",
                "link": 21
              }
            ],
            "outputs": [
              {
                "name": "CONDITIONING",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  24
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ReferenceLatent"
            },
            "widgets_values": []
          },
          {
            "id": 25,
            "type": "ReferenceLatent",
            "title": "Negative reference latent 1",
            "pos": [
              1640,
              600
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 21,
            "mode": 0,
            "inputs": [
              {
                "name": "conditioning",
                "type": "CONDITIONING",
                "link": 22
              },
              {
                "name": "latent",
                "type": "LATENT",
                "link": 23
              }
            ],
            "outputs": [
              {
                "name": "CONDITIONING",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  26
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ReferenceLatent"
            },
            "widgets_values": []
          },
          {
            "id": 22,
            "type": "ReferenceLatent",
            "title": "Positive reference latent 2",
            "pos": [
              1360,
              760
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 22,
            "mode": 0,
            "inputs": [
              {
                "name": "conditioning",
                "type": "CONDITIONING",
                "link": 24
              },
              {
                "name": "latent",
                "type": "LATENT",
                "link": 25
              }
            ],
            "outputs": [
              {
                "name": "CONDITIONING",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  28
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ReferenceLatent"
            },
            "widgets_values": []
          },
          {
            "id": 26,
            "type": "ReferenceLatent",
            "title": "Negative reference latent 2",
            "pos": [
              1640,
              760
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 23,
            "mode": 0,
            "inputs": [
              {
                "name": "conditioning",
                "type": "CONDITIONING",
                "link": 26
              },
              {
                "name": "latent",
                "type": "LATENT",
                "link": 27
              }
            ],
            "outputs": [
              {
                "name": "CONDITIONING",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  30
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ReferenceLatent"
            },
            "widgets_values": []
          },
          {
            "id": 23,
            "type": "ReferenceLatent",
            "title": "Positive reference latent 3",
            "pos": [
              1360,
              920
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 24,
            "mode": 0,
            "inputs": [
              {
                "name": "conditioning",
                "type": "CONDITIONING",
                "link": 28
              },
              {
                "name": "latent",
                "type": "LATENT",
                "link": 29
              }
            ],
            "outputs": [
              {
                "name": "CONDITIONING",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  32
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ReferenceLatent"
            },
            "widgets_values": []
          },
          {
            "id": 27,
            "type": "ReferenceLatent",
            "title": "Negative reference latent 3",
            "pos": [
              1640,
              920
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 25,
            "mode": 0,
            "inputs": [
              {
                "name": "conditioning",
                "type": "CONDITIONING",
                "link": 30
              },
              {
                "name": "latent",
                "type": "LATENT",
                "link": 31
              }
            ],
            "outputs": [
              {
                "name": "CONDITIONING",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  34
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ReferenceLatent"
            },
            "widgets_values": []
          },
          {
            "id": 24,
            "type": "ReferenceLatent",
            "title": "Positive reference latent 4",
            "pos": [
              1360,
              1080
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 26,
            "mode": 0,
            "inputs": [
              {
                "name": "conditioning",
                "type": "CONDITIONING",
                "link": 32
              },
              {
                "name": "latent",
                "type": "LATENT",
                "link": 33
              }
            ],
            "outputs": [
              {
                "name": "CONDITIONING",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  37
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ReferenceLatent"
            },
            "widgets_values": []
          },
          {
            "id": 28,
            "type": "ReferenceLatent",
            "title": "Negative reference latent 4",
            "pos": [
              1640,
              1080
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 27,
            "mode": 0,
            "inputs": [
              {
                "name": "conditioning",
                "type": "CONDITIONING",
                "link": 34
              },
              {
                "name": "latent",
                "type": "LATENT",
                "link": 35
              }
            ],
            "outputs": [
              {
                "name": "CONDITIONING",
                "type": "CONDITIONING",
                "slot_index": 0,
                "links": [
                  38
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "ReferenceLatent"
            },
            "widgets_values": []
          },
          {
            "id": 29,
            "type": "CFGGuider",
            "title": "CFG Guider",
            "pos": [
              1920,
              450
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 28,
            "mode": 0,
            "inputs": [
              {
                "name": "model",
                "type": "MODEL",
                "link": 36
              },
              {
                "name": "positive",
                "type": "CONDITIONING",
                "link": 37
              },
              {
                "name": "negative",
                "type": "CONDITIONING",
                "link": 38
              },
              {
                "name": "cfg",
                "type": "FLOAT",
                "link": null,
                "widget": {
                  "name": "cfg"
                }
              }
            ],
            "outputs": [
              {
                "name": "GUIDER",
                "type": "GUIDER",
                "slot_index": 0,
                "links": [
                  40
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "CFGGuider"
            },
            "widgets_values": [
              1
            ]
          },
          {
            "id": 30,
            "type": "KSamplerSelect",
            "title": "Sampler",
            "pos": [
              1920,
              0
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 29,
            "mode": 0,
            "inputs": [
              {
                "name": "sampler_name",
                "type": "COMBO",
                "link": null,
                "widget": {
                  "name": "sampler_name"
                }
              }
            ],
            "outputs": [
              {
                "name": "SAMPLER",
                "type": "SAMPLER",
                "slot_index": 0,
                "links": [
                  41
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "KSamplerSelect"
            },
            "widgets_values": [
              "euler"
            ]
          },
          {
            "id": 31,
            "type": "RandomNoise",
            "title": "Noise",
            "pos": [
              1920,
              150
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 30,
            "mode": 0,
            "inputs": [
              {
                "name": "noise_seed",
                "type": "INT",
                "link": null,
                "widget": {
                  "name": "noise_seed"
                }
              }
            ],
            "outputs": [
              {
                "name": "NOISE",
                "type": "NOISE",
                "slot_index": 0,
                "links": [
                  39
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "RandomNoise"
            },
            "widgets_values": [
              255738788092452,
              "randomize"
            ]
          },
          {
            "id": 32,
            "type": "SamplerCustomAdvanced",
            "title": "Sampler",
            "pos": [
              2180,
              360
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 31,
            "mode": 0,
            "inputs": [
              {
                "name": "noise",
                "type": "NOISE",
                "link": 39
              },
              {
                "name": "guider",
                "type": "GUIDER",
                "link": 40
              },
              {
                "name": "sampler",
                "type": "SAMPLER",
                "link": 41
              },
              {
                "name": "sigmas",
                "type": "SIGMAS",
                "link": 42
              },
              {
                "name": "latent_image",
                "type": "LATENT",
                "link": 43
              }
            ],
            "outputs": [
              {
                "name": "output",
                "type": "LATENT",
                "slot_index": 0,
                "links": [
                  44
                ]
              },
              {
                "name": "denoised_output",
                "type": "LATENT",
                "slot_index": 1,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "SamplerCustomAdvanced"
            },
            "widgets_values": []
          },
          {
            "id": 33,
            "type": "VAEDecode",
            "title": "Decode",
            "pos": [
              2460,
              360
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 32,
            "mode": 0,
            "inputs": [
              {
                "name": "samples",
                "type": "LATENT",
                "link": 44
              },
              {
                "name": "vae",
                "type": "VAE",
                "link": 45
              }
            ],
            "outputs": [
              {
                "name": "IMAGE",
                "type": "IMAGE",
                "slot_index": 0,
                "links": [
                  46
                ]
              }
            ],
            "properties": {
              "Node name for S&R": "VAEDecode"
            },
            "widgets_values": []
          },
          {
            "id": 34,
            "type": "SaveImage",
            "title": "Save keyframe",
            "pos": [
              2740,
              360
            ],
            "size": [
              260,
              100
            ],
            "flags": {},
            "order": 33,
            "mode": 0,
            "inputs": [
              {
                "name": "images",
                "type": "IMAGE",
                "link": 46
              },
              {
                "name": "filename_prefix",
                "type": "STRING",
                "link": null,
                "widget": {
                  "name": "filename_prefix"
                }
              }
            ],
            "outputs": [
              {
                "name": "images",
                "type": "IMAGE",
                "slot_index": 0,
                "links": []
              }
            ],
            "properties": {
              "Node name for S&R": "SaveImage"
            },
            "widgets_values": [
              "OpenTV/flux2klein-keyframe"
            ]
          }
        ],
        "links": [
          [
            1,
            4,
            0,
            8,
            0,
            "IMAGE"
          ],
          [
            2,
            5,
            0,
            9,
            0,
            "IMAGE"
          ],
          [
            3,
            6,
            0,
            10,
            0,
            "IMAGE"
          ],
          [
            4,
            7,
            0,
            11,
            0,
            "IMAGE"
          ],
          [
            5,
            8,
            0,
            12,
            0,
            "IMAGE"
          ],
          [
            6,
            3,
            0,
            12,
            1,
            "VAE"
          ],
          [
            7,
            9,
            0,
            13,
            0,
            "IMAGE"
          ],
          [
            8,
            3,
            0,
            13,
            1,
            "VAE"
          ],
          [
            9,
            10,
            0,
            14,
            0,
            "IMAGE"
          ],
          [
            10,
            3,
            0,
            14,
            1,
            "VAE"
          ],
          [
            11,
            11,
            0,
            15,
            0,
            "IMAGE"
          ],
          [
            12,
            3,
            0,
            15,
            1,
            "VAE"
          ],
          [
            13,
            8,
            0,
            16,
            0,
            "IMAGE"
          ],
          [
            14,
            16,
            0,
            17,
            0,
            "INT"
          ],
          [
            15,
            16,
            1,
            17,
            1,
            "INT"
          ],
          [
            16,
            16,
            0,
            18,
            1,
            "INT"
          ],
          [
            17,
            16,
            1,
            18,
            2,
            "INT"
          ],
          [
            18,
            2,
            0,
            19,
            1,
            "CLIP"
          ],
          [
            19,
            19,
            0,
            20,
            0,
            "CONDITIONING"
          ],
          [
            20,
            19,
            0,
            21,
            0,
            "CONDITIONING"
          ],
          [
            21,
            12,
            0,
            21,
            1,
            "LATENT"
          ],
          [
            22,
            20,
            0,
            25,
            0,
            "CONDITIONING"
          ],
          [
            23,
            12,
            0,
            25,
            1,
            "LATENT"
          ],
          [
            24,
            21,
            0,
            22,
            0,
            "CONDITIONING"
          ],
          [
            25,
            13,
            0,
            22,
            1,
            "LATENT"
          ],
          [
            26,
            25,
            0,
            26,
            0,
            "CONDITIONING"
          ],
          [
            27,
            13,
            0,
            26,
            1,
            "LATENT"
          ],
          [
            28,
            22,
            0,
            23,
            0,
            "CONDITIONING"
          ],
          [
            29,
            14,
            0,
            23,
            1,
            "LATENT"
          ],
          [
            30,
            26,
            0,
            27,
            0,
            "CONDITIONING"
          ],
          [
            31,
            14,
            0,
            27,
            1,
            "LATENT"
          ],
          [
            32,
            23,
            0,
            24,
            0,
            "CONDITIONING"
          ],
          [
            33,
            15,
            0,
            24,
            1,
            "LATENT"
          ],
          [
            34,
            27,
            0,
            28,
            0,
            "CONDITIONING"
          ],
          [
            35,
            15,
            0,
            28,
            1,
            "LATENT"
          ],
          [
            36,
            1,
            0,
            29,
            0,
            "MODEL"
          ],
          [
            37,
            24,
            0,
            29,
            1,
            "CONDITIONING"
          ],
          [
            38,
            28,
            0,
            29,
            2,
            "CONDITIONING"
          ],
          [
            39,
            31,
            0,
            32,
            0,
            "NOISE"
          ],
          [
            40,
            29,
            0,
            32,
            1,
            "GUIDER"
          ],
          [
            41,
            30,
            0,
            32,
            2,
            "SAMPLER"
          ],
          [
            42,
            18,
            0,
            32,
            3,
            "SIGMAS"
          ],
          [
            43,
            17,
            0,
            32,
            4,
            "LATENT"
          ],
          [
            44,
            32,
            0,
            33,
            0,
            "LATENT"
          ],
          [
            45,
            3,
            0,
            33,
            1,
            "VAE"
          ],
          [
            46,
            33,
            0,
            34,
            0,
            "IMAGE"
          ]
        ],
        "groups": [],
        "config": {},
        "extra": {
          "ds": {
            "scale": 0.6,
            "offset": [
              0,
              0
            ]
          }
        },
        "version": 0.4
      },
  },
];
