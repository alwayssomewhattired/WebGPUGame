
// import OBJFile from 'obj-file-parser';
import * as glMatrix from 'gl-matrix'

import { createGPUBuffer, updateDynamicGPUBuffer, GPUBufferName } from "../Renderer/bufferManager.js";
import { getDevice } from '../Renderer/webgpu.js';
import { updateMatrix as matrix_updateMatrix, createAndStoreMatrix, getMatrix, getMegaMatrixCPUBufferLength, getViewMatrix } from './matrix.js';
import { getMegaMatrixUBO } from '../Renderer/uniform.js';
import { globalTextureBaseIdx, textureCount } from '../Asset_Manager/texture.js';
import { Primitive } from './primitive.js';

export class Mesh {
    #translation;
    #rotation;
    #scale;

    constructor(vCount, vIndexBufferSize, aabbMin, aabbMax, primitives, debugVertexCount, name
    ) {
        
        this.#translation = glMatrix.vec3.fromValues(0.0, 0.0, -10.0);
        this.#rotation = glMatrix.vec3.fromValues(0, 0, 0);
        this.#scale = glMatrix.vec3.fromValues(0.2, 0.2, 0.2);
        
        this.idx = null;
        this.isDirty = false;
        this.name = name
        
        this.primitives = primitives
        
        this.vCount = vCount;
        // this.vData = vData;
        this.vIndexBufferSize = vIndexBufferSize;
        this.aabbMin = aabbMin;
        this.aabbMax = aabbMax;
        this.aabbPositionsBuffer = createAABBPositions(this);
        this.aabbPositionsLength = 24;
        
        // |||| debugVertexBuffer dimensions: normalX,normalY,normalZ,normalEndX,normalEndY,normalEndZ |||||

        // this.debugVertexBuffer = debugVertexBuffer;
        this.debugVertexCount = debugVertexCount;
        
        // ####### matrix indices are internally set
        // DO NOT TOUCH
        // #######
        this.modelMatrixLength = 8; 
        this.modelMatrixIdx = null;
        this.aabbModelIdx = null;
        this.axisArrowsModelIdx = null;
        this.axisArrowsAABBModelIdx = null;
        this.rotationArcModelIdx = null;
        this.rotationArcHeadModelIdx = null;
        this.modelViewIdx = null;
        this.normalMatrixIdx = null;
        
        this.modelMatrixBufferOffset;
        this.initModelMatrix();
        
        
    }

    setTranslation(translation) {
        this.#translation = translation;
        this.isDirty = true;
    }
    setRotation(rotation) {
        this.#rotation = rotation;
        this.isDirty = true;
    }
    setScale(scale) {
        this.#scale = scale;
        this.isDirty = true;
    }

    getMeshTranslation() {
        return this.#translation;
    }
    getRotation() {
        return this.#rotation;
    }
    getScale() {
        return this.#scale;
    }

    initModelMatrix() {
        const mesh = this;
        const translation = mesh.getMeshTranslation();
        const rotation = mesh.getRotation();
        const scale = mesh.getScale()
        const modelMatrix = glMatrix.mat4.create();
        glMatrix.mat4.identity(modelMatrix);
        glMatrix.mat4.translate(modelMatrix, modelMatrix, translation);
        glMatrix.mat4.rotateX(modelMatrix, modelMatrix, rotation[0]);
        glMatrix.mat4.rotateY(modelMatrix, modelMatrix, rotation[1]);
        glMatrix.mat4.rotateZ(modelMatrix, modelMatrix, rotation[2]);
        glMatrix.mat4.scale(modelMatrix, modelMatrix, scale);
        mesh.modelMatrixIdx = createAndStoreMatrix(modelMatrix);

        const aabbModelMatrix = glMatrix.mat4.create();
        glMatrix.mat4.identity(aabbModelMatrix);
        glMatrix.mat4.translate(aabbModelMatrix, aabbModelMatrix, translation);
        glMatrix.mat4.rotateX(aabbModelMatrix, aabbModelMatrix, rotation[0]);
        glMatrix.mat4.rotateY(aabbModelMatrix, aabbModelMatrix, rotation[1]);
        glMatrix.mat4.rotateZ(aabbModelMatrix, aabbModelMatrix, rotation[2]);
        glMatrix.mat4.scale(aabbModelMatrix, aabbModelMatrix, scale);
        mesh.aabbModelIdx = createAndStoreMatrix(aabbModelMatrix);

        const axisArrowsModelMatrix = glMatrix.mat4.create();
        const axisArrowsScale = glMatrix.vec3.fromValues(1.0, 1.0, 1.0);
        glMatrix.mat4.identity(axisArrowsModelMatrix);
        glMatrix.mat4.translate(axisArrowsModelMatrix, axisArrowsModelMatrix, translation);
        glMatrix.mat4.rotateX(axisArrowsModelMatrix, axisArrowsModelMatrix, rotation[0]);
        glMatrix.mat4.rotateY(axisArrowsModelMatrix, axisArrowsModelMatrix, rotation[1]);
        glMatrix.mat4.rotateZ(axisArrowsModelMatrix, axisArrowsModelMatrix, rotation[2]);
        glMatrix.mat4.scale(axisArrowsModelMatrix, axisArrowsModelMatrix, axisArrowsScale);
        mesh.axisArrowsModelIdx = createAndStoreMatrix(axisArrowsModelMatrix);

        const axisArrowsAABBModelMatrix = glMatrix.mat4.create();
        const axisArrowsAABBScale = glMatrix.vec3.fromValues(1.0, 1.0, 1.0);
        glMatrix.mat4.identity(axisArrowsAABBModelMatrix);
        glMatrix.mat4.translate(axisArrowsAABBModelMatrix, axisArrowsAABBModelMatrix, translation);
        glMatrix.mat4.rotateX(axisArrowsAABBModelMatrix, axisArrowsAABBModelMatrix, rotation[0]);
        glMatrix.mat4.rotateY(axisArrowsAABBModelMatrix, axisArrowsAABBModelMatrix, rotation[1]);
        glMatrix.mat4.rotateZ(axisArrowsAABBModelMatrix, axisArrowsAABBModelMatrix, rotation[2]);
        glMatrix.mat4.scale(axisArrowsAABBModelMatrix, axisArrowsAABBModelMatrix, axisArrowsAABBScale);
        mesh.axisArrowsAABBModelIdx = createAndStoreMatrix(axisArrowsAABBModelMatrix);

        const rotationArcModelMatrix = glMatrix.mat4.create();
        glMatrix.mat4.identity(rotationArcModelMatrix);
        glMatrix.mat4.translate(rotationArcModelMatrix, rotationArcModelMatrix, translation);
        glMatrix.mat4.rotateX(rotationArcModelMatrix, rotationArcModelMatrix, rotation[0]);
        glMatrix.mat4.rotateY(rotationArcModelMatrix, rotationArcModelMatrix, rotation[1]);
        glMatrix.mat4.rotateZ(rotationArcModelMatrix, rotationArcModelMatrix, rotation[2]);
        mesh.rotationArcModelIdx = createAndStoreMatrix(rotationArcModelMatrix);

        const rotationArcHeadModelMatrix = glMatrix.mat4.create();
        const rotationArcHeadScale = glMatrix.vec3.fromValues(0.1, 0.1, 0.1);
        glMatrix.mat4.identity(rotationArcHeadModelMatrix);
        glMatrix.mat4.translate(rotationArcHeadModelMatrix, rotationArcHeadModelMatrix, translation);
        glMatrix.mat4.translate(rotationArcHeadModelMatrix, rotationArcHeadModelMatrix, [1.0, 0, 0]);
        glMatrix.mat4.rotateX(rotationArcHeadModelMatrix, rotationArcHeadModelMatrix, rotation[0]);
        glMatrix.mat4.rotateY(rotationArcHeadModelMatrix, rotationArcHeadModelMatrix, rotation[1]);
        glMatrix.mat4.rotateZ(rotationArcHeadModelMatrix, rotationArcHeadModelMatrix, rotation[2]);
        glMatrix.mat4.scale(rotationArcHeadModelMatrix, rotationArcHeadModelMatrix, rotationArcHeadScale);
        mesh.rotationArcHeadModelIdx = createAndStoreMatrix(rotationArcHeadModelMatrix);

        const viewMatrix = getViewMatrix();
        const modelViewMatrix = glMatrix.mat4.create();
        glMatrix.mat4.multiply(modelViewMatrix, modelMatrix, viewMatrix);
        mesh.modelViewIdx = createAndStoreMatrix(modelViewMatrix);

        const normalMatrix = glMatrix.mat4.create();
        glMatrix.mat4.invert(normalMatrix, modelViewMatrix);
        glMatrix.mat4.transpose(normalMatrix, normalMatrix);
        mesh.normalMatrixIdx = createAndStoreMatrix(normalMatrix);
    }
}

// | runs once per mesh
export function createMesh(primitiveAOS, device, primitiveGlobalIndicesAOS,
    meshVertexSize, meshIndexSize, aabbMin, aabbMax, debugVertexCount, meshName
) {

    const primitiveData = [];

    const f32SizeBytes      = 4;
    let idxType = null; 

    const vertexElementsCount = 8 // 3-pos, 2-uv, 3-norm
    const vertexStrideBytes = vertexElementsCount * f32SizeBytes;

    for (const primitive of primitiveGlobalIndicesAOS) {
        const globalIndicesOffset = primitive.indexOffset;
        const globalVerticesOffset = primitive.vertexOffset;
        const positions = primitive.positions;
        const texCoords = primitive.texCoords;
        const normals = primitive.normals;
        const indices = primitive.indices;
        const indexTypeSizeBytes = primitive.indexTypeSizeBytes;
 
        const idxType = primitive.idxType;
        
        const idxOffset = globalIndicesOffset;
        const idxOffsetBytes = idxOffset * indexTypeSizeBytes;
        const vertexOffsetBytes = globalVerticesOffset * f32SizeBytes;

        const globalTexturesOffset = globalTextureBaseIdx + primitive.materialIdx;
        
        const idxSize = primitive.indicesCount;
        const idxSizeBytes = idxSize * indexTypeSizeBytes;
        
        const verticesSize = primitive.verticesSize;
        const vertexSizeBytes = verticesSize * f32SizeBytes;
        const vertexCount = verticesSize / vertexElementsCount;

        const primitiveObject = new Primitive(vertexOffsetBytes, vertexSizeBytes, globalVerticesOffset, idxOffset, idxSize,
            idxOffsetBytes, idxSizeBytes, vertexStrideBytes, verticesSize, vertexCount, globalTexturesOffset,
            indexTypeSizeBytes, idxType);

        primitiveData.push(primitiveObject);
        
        
    }

    // const vertexCount = vertexData.length / vertexElementsCount;
    // vertexData = new Float32Array(vertexData);
    // if (idxType === "Uint32Array") indexData = new Uint32Array(indexData);
    // if (idxType === "Uint16Array") indexData = new Uint16Array(indexData);
    // const vertexBuffer = createGPUBuffer(device, vertexData, vertexData.byteLength, GPUBufferUsage.VERTEX);
    // const indexBuffer = createGPUBuffer(device, indexData, indexData.byteLength, GPUBufferUsage.INDEX);

    // debugVertexData = new Float32Array(debugVertexData);
    // const debugVertexBuffer = createGPUBuffer(device, debugVertexData, debugVertexData.byteLength, GPUBufferUsage.VERTEX);

    const mesh = new Mesh(meshVertexSize, meshIndexSize, 
        aabbMin, aabbMax, primitiveData, debugVertexCount
    );

    return mesh;
}

function createAABBPositions(mesh) {
    const min = mesh.aabbMin;
    const max = mesh.aabbMax;

    const positions = new Float32Array([

        // FRONT FACE
        min[0], min[1], min[2],
        max[0], min[1], min[2],

        max[0], min[1], min[2],
        max[0], max[1], min[2],

        max[0], max[1], min[2],
        min[0], max[1], min[2],

        min[0], max[1], min[2],
        min[0], min[1], min[2],


        // BACK FACE
        min[0], min[1], max[2],
        max[0], min[1], max[2],

        max[0], min[1], max[2],
        max[0], max[1], max[2],

        max[0], max[1], max[2],
        min[0], max[1], max[2],

        min[0], max[1], max[2],
        min[0], min[1], max[2],


        // CONNECTING EDGES
        min[0], min[1], min[2],
        min[0], min[1], max[2],

        max[0], min[1], min[2],
        max[0], min[1], max[2],

        max[0], max[1], min[2],
        max[0], max[1], max[2],

        min[0], max[1], min[2],
        min[0], max[1], max[2],
    ]);

    return createGPUBuffer(getDevice(), positions, positions.byteLength, GPUBufferUsage.VERTEX,
    GPUBufferName.AABB_POSITIONS_AGAIN
);
}