import { filePaths, sceneNameToIndexMap } from "./fileParser.js";
import { getAddressMode, getMagFilter, getMinFilter } from "../Tools/openglEnums.js";
import { globalTextureUBO, setGlobalTextureUBO, updateGlobalTextureUBO } from "../Renderer/uniform.js";
import { getDevice, ZACH_GAME_PATH } from "../Renderer/webgpu.js";
import { getScene } from "../SceneLogic/scene.js";

/// TEXTURE FACTS 
// 1: we force 1024 x 1024 dimensions for every texture. 
// 2: we create one mega-sampler that holds all textures.

export let textureCount = 0;
// | total counter for all textures
export function globalTextureCountIncrement(inc) {
    textureCount += inc;
}

export let globalTextureBaseIdx = 0;
// steps through all textures of an entity at a time
export function globalTextureBaseIdxIncrement(inc) {
    globalTextureBaseIdx += inc;
}

export let globalTextureIndices = [];
let globalTextureIndicesOffset = 0;
export function appendBlankGlobalTextureIndices(textureCount) {
    for (let i=0; i<textureCount; i++) {
        const arr = new Array(64);
        arr[0] = globalTextureIndicesOffset;
        globalTextureIndices.push(...arr);
        globalTextureIndicesOffset++;
    }
}


export async function parseTexturesFromGLB(json, binBuffer, globalTextureBuffer, textureDescriptor, 
    globalTextureBaseIdx
) {
    const device = getDevice();
    const materials = json.materials;
    const textures = json.textures;
    const samplers = json.samplers;
    const images = json.images;
    const bufferViews = json.bufferViews;

    for (const material of materials) {
        let textureIndex = 0;
        let baseColorFactor = [1,1,1,1]; // - figure out how to store this and pass with texture index
        console.log(material)
        if (material.pbrMetallicRoughness.baseColorTexture) {
            textureIndex = material.pbrMetallicRoughness.baseColorTexture.index;
        } 
        if (material.pbrMetallicRoughness.baseColorFactor) {
            baseColorFactor = material.pbrMetallicRoughness.baseColorFactor;
        }
        const texture = textures[textureIndex];
        const image = images[texture.source];
        const bufferView = bufferViews[image.bufferView];

        // image extraction
        const imageBytes = new Uint8Array(
            binBuffer,
            bufferView.byteOffset,
            bufferView.byteLength
        );
        const blob = new Blob(
            [imageBytes],
            { type: image.mimeType }
        );
        const bitMap = await createImageBitmap(blob);
        
        updateGlobalTextureUBO(bitMap, globalTextureBaseIdx + textureIndex, textureDescriptor)
        
        bitMap.close();        
    }

}

export async function parseTexturesFromOBJ(materials, textureDescriptor, globalTextureBaseIdx) {

    for (const [name, path] of materials) {
        const response = await fetch(ZACH_GAME_PATH + '/' + path);
    
        const blob = await response.blob();
        const imgBitmap = await createImageBitmap(blob);

        updateGlobalTextureUBO(imgBitmap, globalTextureBaseIdx, textureDescriptor)

        imgBitmap.close();

    }
}

export let sampler = null;

function createSampler() {
    sampler = getDevice().createSampler({
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        magFilter: 'linear',
        minFilter: 'linear',
        minmapFilter: 'linear',
    });
}

export async function initTextures() {

    createSampler();
    const textureDescriptor = {
        size: { width: 1024, height: 1024, depthOrArrayLayers: textureCount},
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT 
    };

   setGlobalTextureUBO(textureDescriptor);

    const scene = getScene();
    for (let i = 0; i < scene.length; i++) {
        const entity = scene[i];
        if (entity.fileExt === 'glb') {
            parseTexturesFromGLB(entity.json, entity.binBuffer, globalTextureUBO, textureDescriptor, 
                entity.globalTextureBaseIdx);
        } else if (entity.fileExt === 'obj') {
            parseTexturesFromOBJ(entity.materials, textureDescriptor, entity.globalTextureBaseIdx);
        }
        appendBlankGlobalTextureIndices(entity.json.textures.length);
    }
} 
