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
// - we need to pass in
export function appendBlankGlobalTextureIndices(entity) {
    const textureCount = entity.json.materials.length;
    // console.log(entity);
    // console.log(Object.keys(entity.baseColorFactors).length)
    for (let i=0; i<textureCount; i++) {
        const baseColorFactor = entity.baseColorFactors[i];
        const arr = new Array(64); // | 256byte padding
        // | texture indices
        arr[0] = globalTextureIndicesOffset;
        // | baseColorFactor
        arr[1] = baseColorFactor[0];
        arr[2] = baseColorFactor[1];
        arr[3] = baseColorFactor[2];
        arr[4] = baseColorFactor[3];
        // console.log(arr)
        globalTextureIndices.push(...arr);
        globalTextureIndicesOffset++;
    }
}


export async function parseTexturesFromGLB(entity, globalTextureBuffer, textureDescriptor) {
    const json = entity.json;
    const binBuffer = entity.binBuffer;
    const globalTextureBaseIdx = entity.globalTextureBaseIdx;

    const device = getDevice();
    const materials = json.materials;
    const textures = json.textures;
    const samplers = json.samplers;
    const images = json.images;
    const bufferViews = json.bufferViews;
    for (const material of materials) {
        let textureIndex = 0;

        if (material.pbrMetallicRoughness.baseColorTexture) {
            textureIndex = material.pbrMetallicRoughness.baseColorTexture.index;
        } 
        if (material.pbrMetallicRoughness.baseColorFactor) {
            entity.baseColorFactors.push(material.pbrMetallicRoughness.baseColorFactor);
        } else {
            entity.baseColorFactors.push([1.0, 1.0, 1.0, 1.0]);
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
            await parseTexturesFromGLB(entity, globalTextureUBO, textureDescriptor)
        } else if (entity.fileExt === 'obj') {
            parseTexturesFromOBJ(entity.materials, textureDescriptor, entity.globalTextureBaseIdx);
        }
        appendBlankGlobalTextureIndices(entity);
    }
}
