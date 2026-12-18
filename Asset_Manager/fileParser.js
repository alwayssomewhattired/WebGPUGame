
// import OBJFile from 'obj-file-parser';
import * as glMatrix from 'gl-matrix'

import { createMesh } from '../SceneLogic/mesh.js';
import { Entity } from '../SceneLogic/entity.js';
import { getDevice, ZACH_GAME_PATH } from '../Renderer/webgpu.js';
import { getMegaMatrixCPUBufferLength, updateMatrix } from '../SceneLogic/matrix.js';
import { globalTextureBaseIdx, globalTextureBaseIdxIncrement, parseTexturesFromGLB, textureCount, globalTextureCountIncrement } from './texture.js';
import { fanTriangulation } from '../Tools/tools.js';
import { Model } from '../SceneLogic/model.js';
import { addToScene, getScene } from '../SceneLogic/scene.js';
import { getVertexBufferLength, updateVertexBuffer } from '../SceneLogic/Buffers/vertexBuffer.js';
import { getIndexBufferLength, updateIndexBuffer } from '../SceneLogic/Buffers/indexBuffer.js';
import { updateDebugVertexBuffer } from '../SceneLogic/Buffers/debugVertexBuffer.js';
import { parseOBJ } from './objFileParser.js';
import { globalMaterialCountIncrement } from './materials.js';

export const filePaths = [
    // ZACH_GAME_PATH + '/models/psx-rat/source/rat.obj',
    // ZACH_GAME_PATH + '/models/stop-sign-psx/source/stop-sign.obj',
    // | sadly no pizzeria yet :(
    // | I think file exported wrong
    // | Need to check in blender first
    // ZACH_GAME_PATH + '/models/psx_japanese_warehouse.glb',
    ZACH_GAME_PATH + '/models/pizzeria.glb',
    // ZACH_GAME_PATH + '/models/pyramid_head.glb'
];

export const sceneNameToIndexMap = new Map([
    // ["rat", 0],
    // ['stop-sign', 1],
    // ['jap-warehouse', 0],
    ['pizzeria', 0],
    // ['pyramid-head', 1]
]);

let m_entityIdx = 0;
let m_meshIdx = 0;
export async function createEntity(arrayBuffer, path) {
    let entityMeshes = [];
    let json = null;
    let binBuffer = null;
    let materials = null;
    const device = getDevice();
    let meshes = null;

    let result = null;
    let mtlBody = null;
    const extension = path.split('.').pop();
    if (extension === "glb") {
        const glbReturn = await parseGLB(arrayBuffer);
        meshes = glbReturn.meshes;
        for (const mesh of meshes) entityMeshes.push(mesh);
        json = glbReturn.json;
        binBuffer = glbReturn.binBuffer;
        globalTextureCountIncrement(json.textures.length);
        globalMaterialCountIncrement(json.materials.length);
    } else {
        const models = await parseOBJ(path);
        meshes = models.meshes;
        materials = models.materials;
        for (const mesh of meshes) {
            console.log(mesh)
            entityMeshes.push(mesh);
        }
    }

        const translation = glMatrix.vec3.create();
        const color = glMatrix.vec3.create();

        const modelMatrixIdx = getMegaMatrixCPUBufferLength();

        const name = path.slice(0, -4).split('/')[3];
        const entity = new Entity(entityMeshes, color, path, modelMatrixIdx, materials, m_entityIdx, extension, 
            json, binBuffer, globalTextureBaseIdx, name
        );
        if (json) {    
            globalTextureBaseIdxIncrement(json.images.length);
        } else {
            globalTextureBaseIdxIncrement(1); // - temporary and only for when we do obj for some reason
        }

        m_entityIdx++;
        addToScene(entity);

}


let m_globalIndexCount = 0;
let m_debugVertexCount = 0;
let m_globalVertexCount = 0;

export async function parseGLB(arrayBuffer) {

    const view = new DataView(arrayBuffer);
    const aabbMin = [];
    const aabbMax = [];

    const magic = String.fromCharCode(
        view.getUint8(0),
        view.getUint8(1),
        view.getUint8(2),
        view.getUint8(3)
    );

    if (magic !== "glTF") throw new Error("File is not GLB");

    const version = view.getUint32(4, true);
    const length = view.getUint32(8, true);

    let offset = 12;

    let json = null;
    let binBuffer = null;
    let binOffset = null;

    while (offset < length) {
        const chunkLength = view.getUint32(offset, true);
        offset += 4;

        const chunkType = view.getUint32(offset, true);
        offset += 4;

        const chunkBytes = new Uint8Array(arrayBuffer, offset, chunkLength);

        // JSON chunk
        if (chunkType === 0x4E4F534A) {
            json = JSON.parse(new TextDecoder().decode(chunkBytes));
        }

        // BIN chunk
        if (chunkType === 0x004E4942) {
            // binBuffer = chunkBytes.buffer;
            binBuffer = arrayBuffer.slice(offset, offset + chunkLength);
        }

        offset += chunkLength;
    }
    
    let normalLength = 2.0;
    const meshes = [];
    
    const textureCount = json.images.length;
    
    for (const mesh of json.meshes) {
        let meshVertexFloatsLength = 0;
        let meshIndexLength = 0;
        const primitives =  [];
        const primitivesGlobalIndices = [];
        const globalVerticesOffset = getVertexBufferLength();


        for (let i = 0; i < mesh.primitives.length; i++) {
            extractPrimitiveFromMeshGlB(mesh, meshVertexFloatsLength, meshIndexLength, 
                primitives, primitivesGlobalIndices, i, json, binBuffer, aabbMin, aabbMax, normalLength);
        }
        
        meshes.push(createMesh(primitives, getDevice(), primitivesGlobalIndices, meshVertexFloatsLength, meshIndexLength, 
        aabbMin, aabbMax, m_debugVertexCount, "name is broken fix it fuck you"));

    }

    return {
        meshes: meshes,
        json:   json,
        binBuffer: binBuffer,
        textureCount: textureCount
    };
}



function extractPrimitiveFromMeshGlB(glbMesh, meshVertexFloatsLength, 
    meshIndexLength, primitives, primitivesGlobalIndices, i, json, binBuffer, aabbMin, aabbMax, normalLength) {

    const primitiveStruct = {
        positions: null,
        texCoords: null,
        normals: null,
        indices: null,
        materialIdx: null,
        indicesCount: null
    };

    const primitiveIndicesStruct = {
        positions: [],
        texCoords: [],
        normals: [],
        indices: [],
        indicesCount: null,
        materialIdx: null,
        indexTypeSizeBytes: null,
        idxType: null,
        debugVertices: [],
        verticesSize: 0,
        vertexOffset: 0,
        indexOffset: 0
    };

    const primitive = glbMesh.primitives[i];

    let accessorIndex = null;

    let accessor = null;

    let bufferView = null;

    let finalByteOffset = null;

    let vertexElements = null;

    let vertexFloatsCount = null;

    primitiveIndicesStruct.vertexOffset = m_globalVertexCount;
    if (primitiveIndicesStruct.vertexOffset < 0) primitiveIndicesStruct.vertexOffset = 0;

    // | Positions
    accessorIndex = primitive.attributes.POSITION;
    accessor = json.accessors[accessorIndex];
    bufferView = json.bufferViews[accessor.bufferView];
    finalByteOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    vertexElements = getVertexElementsFromGLB(accessor.type);
    vertexFloatsCount = vertexElements * accessor.count;
    primitiveStruct.positions = getTypedArrayFromGLB(accessor.componentType, binBuffer, finalByteOffset, vertexFloatsCount);
    primitiveIndicesStruct.verticesSize += primitiveStruct.positions.length;
    meshVertexFloatsLength += primitiveStruct.positions.length;
    const vertexCount = accessor.count;

    // | UV's
    accessorIndex = primitive.attributes.TEXCOORD_0;
    accessor = json.accessors[accessorIndex];
    bufferView = json.bufferViews[accessor.bufferView];
    finalByteOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    vertexElements = getVertexElementsFromGLB(accessor.type);
    vertexFloatsCount = vertexElements * accessor.count;
    primitiveStruct.texCoords = getTypedArrayFromGLB(accessor.componentType, binBuffer, finalByteOffset, vertexFloatsCount);
    primitiveIndicesStruct.verticesSize += primitiveStruct.texCoords.length;
    meshVertexFloatsLength += primitiveStruct.texCoords.length;

    // | Normals
    accessorIndex = primitive.attributes.NORMAL;
    accessor = json.accessors[accessorIndex];
    bufferView = json.bufferViews[accessor.bufferView];
    finalByteOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    vertexElements = getVertexElementsFromGLB(accessor.type);
    vertexFloatsCount = vertexElements * accessor.count;
    primitiveStruct.normals = getTypedArrayFromGLB(accessor.componentType, binBuffer, finalByteOffset, vertexFloatsCount);
    primitiveIndicesStruct.verticesSize += primitiveStruct.normals.length;
    meshVertexFloatsLength += primitiveStruct.normals.length;


    const vertexIterationSize = Math.max(
        primitiveStruct.positions.length,
        primitiveStruct.texCoords.length,
        primitiveStruct.normals.length
    );
    
    // ** here we interleave our vertex buffer

    let vertexUVSize = 0;
    for (let i=0; i<vertexIterationSize; i+=3) {

        for (let j=i; j<i+3; j++) {
            primitiveIndicesStruct.positions.push(updateVertexBuffer(primitiveStruct.positions[j]));
        }

        for (let j = vertexUVSize; j < vertexUVSize+2; j++) {
            primitiveIndicesStruct.texCoords.push(updateVertexBuffer(primitiveStruct.texCoords[j]));
        }

        vertexUVSize+=2;

        for (let j=i; j<i+3; j++) {
            primitiveIndicesStruct.normals.push(updateVertexBuffer(primitiveStruct.normals[j]));
        }
    }


    // | Indices
    accessorIndex = primitive.indices;
    accessor = json.accessors[accessorIndex];
    bufferView = json.bufferViews[accessor.bufferView];
    finalByteOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    vertexElements = getVertexElementsFromGLB(accessor.type);
    vertexFloatsCount = accessor.count;
    meshIndexLength += accessor.count;
    
    primitiveStruct.indices = getTypedArrayFromGLB(accessor.componentType, binBuffer, finalByteOffset, vertexFloatsCount);
    primitiveIndicesStruct.indicesCount = primitiveStruct.indices.length;

    const idxType = primitive.indices.constructor.name;

    primitiveIndicesStruct.indexTypeSizeBytes = 4;

    primitiveIndicesStruct.idxType = idxType;

    const primitiveVertexCount = primitiveStruct.positions.length;
    for (const e of primitiveStruct.indices) {
        const index = e + (m_globalVertexCount);
        primitiveIndicesStruct.indices.push(updateIndexBuffer(index));
    }

    primitiveIndicesStruct.materialIdx = primitive.material;
    debugVertexParse(primitiveStruct, primitiveIndicesStruct, aabbMin, aabbMax, normalLength);
    primitiveIndicesStruct.indexOffset = m_globalIndexCount;

    m_globalIndexCount += primitiveStruct.indices.length;
    m_globalVertexCount += vertexCount;

    primitives.push(primitiveStruct);
    primitivesGlobalIndices.push(primitiveIndicesStruct);

}




export function debugVertexParse(primitiveStruct, primitiveIndicesStruct, aabbMin, aabbMax, normalLength=2.0,
    primitivePositions, primitiveTexCoords, primitiveNormals
) {

    let positions = null;
    let texCoords = null;
    let normals = null;


    if (primitiveStruct != null) {
        positions = primitiveStruct.positions;
        texCoords = primitiveStruct.texCoords;
        normals = primitiveStruct.normals;
    } else {
        positions = primitivePositions;
        texCoords = primitiveTexCoords;
        normals = primitiveNormals;
    }

    // | debug stuff
    const vertexIterationLength = Math.max(positions.length, texCoords.length, normals.length);
    const vertexIterationStride = 3; 
    for (let i = 0; i < vertexIterationLength; i += vertexIterationStride) {
        let aabbIdx = 0;
        // | Positions
        for (let j = i; j < (i+3); j++) {
            const pos = positions[j]
            // | AABB
            aabbMin[aabbIdx] = Math.min(pos, aabbMin[aabbIdx]);
            aabbMax[aabbIdx] = Math.max(pos, aabbMax[aabbIdx]);
            aabbIdx++;
            primitiveIndicesStruct.debugVertices = updateDebugVertexBuffer(positions[j]);
            m_debugVertexCount++;
        }
        // | Normals
        for (let j = i; j < (i+3); j++) {
            primitiveIndicesStruct.debugVertices = updateDebugVertexBuffer((positions[j] + normals[j]) * normalLength);
            m_debugVertexCount++;
        }
    }
}

function getVertexElementsFromGLB(type) {
    switch (type) {
        case 'VEC3':    return 3;
        case 'VEC2':    return 2;
        case 'SCALAR':  return 1
        default: throw new Error("getVertexElementsFromGLB failure");
    }
}

function getTypedArrayFromGLB(componentType, buffer, offset, length) {
    switch (componentType) {
        case 5126: return new Float32Array(buffer, offset, length);
        case 5123: return new Uint16Array(buffer, offset, length);
        case 5125: return new Uint32Array(buffer, offset, length);
        case 5121: return new Uint8Array(buffer, offset, length);
        default: throw new Error("GLB has unknown type");
    }
}