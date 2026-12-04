const mongoose = require('mongoose');
const { getTenantContext, tenantEnforcementEnabled } = require('../utils/tenantContext');

function addTenantConstraint(query) {
  if (!tenantEnforcementEnabled()) return;
  const context = getTenantContext();
  if (!context) throw new Error('Tenant context is required for school data access.');
  if (context.bypassTenant === true && context.role === 'super_admin') return;
  if (!mongoose.isValidObjectId(context.schoolId)) throw new Error('A valid authenticated school context is required.');

  const current = query.getQuery();
  query.setQuery({ $and: [current, { schoolId: new mongoose.Types.ObjectId(context.schoolId) }] });
}

function addTenantToUpdate(query) {
  addTenantConstraint(query);
  if (!tenantEnforcementEnabled()) return;
  const context = getTenantContext();
  if (context?.bypassTenant === true && context.role === 'super_admin') return;

  const update = query.getUpdate();
  if (!update) return;
  if (Array.isArray(update)) {
    throw new Error('Pipeline updates are not supported for tenant-scoped records.');
  }
  const isReplacement = !Object.keys(update).some((key) => key.startsWith('$'));
  if (isReplacement) {
    update.schoolId = new mongoose.Types.ObjectId(context.schoolId);
    query.setUpdate(update);
    return;
  }
  for (const [operator, values] of Object.entries(update)) {
    if (!operator.startsWith('$') || !values || typeof values !== 'object') continue;
    delete values.schoolId;
    if (operator === '$rename') {
      for (const [path, destination] of Object.entries(values)) {
        if (path === 'schoolId' || destination === 'schoolId') delete values[path];
      }
    }
  }
  if (query.getOptions().upsert) {
    update.$setOnInsert = { ...(update.$setOnInsert || {}), schoolId: new mongoose.Types.ObjectId(context.schoolId) };
  }
  query.setUpdate(update);
}

function getReference(schemaType) {
  return schemaType?.options?.ref
    || schemaType?.caster?.options?.ref
    || schemaType?.$embeddedSchemaType?.options?.ref;
}

function getEmbeddedSchema(schemaType) {
  return schemaType?.schema || schemaType?.caster?.schema || schemaType?.$embeddedSchemaType?.schema;
}

function listValues(value) {
  return value == null ? [] : Array.isArray(value) ? value : [value];
}

function readField(value, pathName) {
  return value && typeof value.get === 'function' ? value.get(pathName) : value?.[pathName];
}

function referenceValues(value) {
  if (value == null) return [];
  if (value && typeof value === 'object' && Array.isArray(value.$each)) return value.$each.filter(Boolean);
  return listValues(value).filter(Boolean);
}

function collectDocumentReferences(schema, document, prefix = '', output = []) {
  for (const [pathName, schemaType] of Object.entries(schema.paths)) {
    if (pathName === '_id' || pathName === '__v') continue;
    const fullPath = prefix ? `${prefix}.${pathName}` : pathName;
    const value = readField(document, pathName);
    const ref = getReference(schemaType);
    if (ref) {
      const identifiers = referenceValues(value);
      if (identifiers.length) output.push({ pathName: fullPath, ref, identifiers });
      continue;
    }
    const childSchema = getEmbeddedSchema(schemaType);
    if (childSchema) {
      for (const child of listValues(value)) {
        collectDocumentReferences(childSchema, child, fullPath, output);
      }
    }
  }
  return output;
}

function resolveSchemaPath(schema, pathName) {
  const parts = pathName.split('.').filter((part) => part && !/^\d+$/.test(part)
    && part !== '$' && part !== '$[]' && !part.startsWith('$['));
  let currentSchema = schema;
  let schemaType;
  for (let index = 0; index < parts.length; index++) {
    schemaType = currentSchema.path(parts[index]);
    if (!schemaType) return null;
    if (index < parts.length - 1) {
      currentSchema = getEmbeddedSchema(schemaType);
      if (!currentSchema) return null;
    }
  }
  return schemaType;
}

function collectUpdateReferences(schema, value, prefix, output) {
  for (const [pathName, schemaType] of Object.entries(schema.paths)) {
    if (pathName === '_id' || pathName === '__v') continue;
    const fieldValue = readField(value, pathName);
    const fullPath = prefix ? `${prefix}.${pathName}` : pathName;
    const ref = getReference(schemaType);
    if (ref) {
      const identifiers = referenceValues(fieldValue);
      if (identifiers.length) output.push({ pathName: fullPath, ref, identifiers });
      continue;
    }
    const childSchema = getEmbeddedSchema(schemaType);
    if (childSchema) {
      const items = Array.isArray(fieldValue) && fieldValue.$each ? fieldValue.$each : listValues(fieldValue);
      for (const child of items) collectUpdateReferences(childSchema, child, fullPath, output);
    }
  }
}

async function validateUpdateReferences(schema, query) {
  if (!tenantEnforcementEnabled()) return;
  const context = getTenantContext();
  if (context?.bypassTenant === true && context.role === 'super_admin') return;
  const update = query.getUpdate();
  if (!update || Array.isArray(update)) return;
  const referenceChanges = [];
  const operators = ['$set', '$setOnInsert', '$push', '$addToSet'];
  for (const operator of operators) {
    const values = update[operator];
    if (!values || typeof values !== 'object') continue;
    for (const [pathName, value] of Object.entries(values)) {
      const schemaType = resolveSchemaPath(schema, pathName);
      const ref = getReference(schemaType);
      const identifiers = referenceValues(value);
      if (ref && identifiers.length) {
        referenceChanges.push({ pathName, ref, identifiers });
      } else {
        const childSchema = getEmbeddedSchema(schemaType);
        if (childSchema) collectUpdateReferences(childSchema, value, pathName, referenceChanges);
      }
    }
  }
  const isReplacement = !Object.keys(update).some((key) => key.startsWith('$'));
  if (isReplacement) {
    collectUpdateReferences(schema, update, '', referenceChanges);
  }
  for (const { pathName, ref, identifiers } of referenceChanges) {
    const uniqueIdentifiers = Array.from(new Map(identifiers.map((id) => [String(id), id])).values());
    const ReferencedModel = mongoose.model(ref);
    const validCount = await ReferencedModel.countDocuments({ _id: { $in: uniqueIdentifiers } });
    if (validCount !== uniqueIdentifiers.length) {
      throw new Error(`${pathName} must reference records from this school.`);
    }
  }
}

function constrainPipeline(pipeline, schoolId) {
  for (const stage of pipeline) {
    if (stage.$out || stage.$merge) {
      throw new Error('Tenant-scoped aggregations cannot write to other collections.');
    }
    if (stage.$lookup) {
      if (stage.$lookup.pipeline) constrainPipeline(stage.$lookup.pipeline, schoolId);
      else if (stage.$lookup.localField && stage.$lookup.foreignField) {
        const { from, localField, foreignField, as, let: variables } = stage.$lookup;
        const lookupPipeline = [
          { $match: { $expr: { $eq: [`$${foreignField}`, `$$tenantJoinValue`] } } },
          { $match: { schoolId: new mongoose.Types.ObjectId(schoolId) } },
        ];
        stage.$lookup = {
          from,
          let: { ...(variables || {}), tenantJoinValue: `$${localField}` },
          pipeline: lookupPipeline,
          as,
        };
      }
    }
    if (stage.$unionWith) {
      if (stage.$unionWith.pipeline) constrainPipeline(stage.$unionWith.pipeline, schoolId);
      else if (typeof stage.$unionWith === 'string') {
        stage.$unionWith = { coll: stage.$unionWith, pipeline: [{ $match: { schoolId: new mongoose.Types.ObjectId(schoolId) } }] };
      } else {
        stage.$unionWith.pipeline = [{ $match: { schoolId: new mongoose.Types.ObjectId(schoolId) } }];
      }
    }
    if (stage.$graphLookup) {
      stage.$graphLookup.restrictSearchWithMatch = {
        ...(stage.$graphLookup.restrictSearchWithMatch || {}),
        schoolId: new mongoose.Types.ObjectId(schoolId),
      };
    }
    if (stage.$facet) {
      for (const branch of Object.values(stage.$facet)) constrainPipeline(branch, schoolId);
    }
  }
  const match = { $match: { schoolId: new mongoose.Types.ObjectId(schoolId) } };
  const first = pipeline[0];
  if (first?.$geoNear) pipeline.splice(1, 0, match);
  else if (first?.$search || first?.$vectorSearch || first?.$changeStream) pipeline.splice(1, 0, match);
  else pipeline.unshift(match);
}

function tenantPlugin(schema) {
  if (!schema.path('schoolId')) {
    schema.add({
      schoolId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'School',
        required: false,
        index: true,
      },
    });
  }

  schema.pre('validate', async function () {
    if (!tenantEnforcementEnabled()) return;
    const context = getTenantContext();
    if (!context) throw new Error('Tenant context is required for school data writes.');
    if (context.bypassTenant === true && context.role === 'super_admin') return;
    if (!mongoose.isValidObjectId(context.schoolId)) throw new Error('A valid authenticated school context is required.');
    if (this.isNew || !this.schoolId) this.schoolId = context.schoolId;
    else if (String(this.schoolId) !== String(context.schoolId)) throw new Error('School ownership cannot be changed.');

    for (const { pathName, ref, identifiers } of collectDocumentReferences(schema, this)) {
      const uniqueIdentifiers = Array.from(new Map(identifiers.map((identifier) => [String(identifier), identifier])).values());
      const ReferencedModel = mongoose.model(ref);
      const validCount = await ReferencedModel.countDocuments({ _id: { $in: uniqueIdentifiers } });
      if (validCount !== uniqueIdentifiers.length) {
        throw new Error(`${pathName} must reference records from this school.`);
      }
    }
  });

  schema.pre('insertMany', function (next, documents) {
    if (!tenantEnforcementEnabled()) return next();
    const context = getTenantContext();
    if (!context) return next(new Error('Tenant context is required for bulk inserts.'));
    if (context.bypassTenant === true && context.role === 'super_admin') return next();
    if (!mongoose.isValidObjectId(context.schoolId)) return next(new Error('A valid authenticated school context is required.'));
    for (const document of documents) {
      if (document.schoolId && String(document.schoolId) !== String(context.schoolId)) {
        return next(new Error('School ownership cannot be changed.'));
      }
      document.schoolId = context.schoolId;
    }
    next();
  });

  for (const operation of ['find', 'findOne', 'countDocuments', 'updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete', 'deleteOne', 'deleteMany']) {
    schema.pre(operation, async function () {
      if (operation.startsWith('update') || operation === 'findOneAndUpdate' || operation === 'findOneAndReplace') {
        addTenantToUpdate(this);
        await validateUpdateReferences(schema, this);
      } else {
        addTenantConstraint(this);
      }
    });
  }

  schema.pre('replaceOne', async function () {
    addTenantToUpdate(this);
    await validateUpdateReferences(schema, this);
  });

  schema.pre('distinct', function () {
    addTenantConstraint(this);
  });

  schema.pre('aggregate', function () {
    if (!tenantEnforcementEnabled()) return;
    const context = getTenantContext();
    if (!context) throw new Error('Tenant context is required for school aggregations.');
    if (context.bypassTenant === true && context.role === 'super_admin') return;
    if (!mongoose.isValidObjectId(context.schoolId)) throw new Error('A valid authenticated school context is required.');
    constrainPipeline(this.pipeline(), context.schoolId);
  });
}

module.exports = tenantPlugin;
