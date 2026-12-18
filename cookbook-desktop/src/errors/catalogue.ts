export interface ErrorDefinition {
  readonly code: string
  readonly message: string
  readonly status: number
  readonly userMessage?: string
}

function define<const Definition extends ErrorDefinition>(definition: Definition): Definition {
  return definition
}

export const ERRORS = {
  RECIPE_NOT_FOUND: define({
    code: 'RECIPE_NOT_FOUND',
    message: 'Recipe {id} was not found',
    status: 404,
    userMessage: 'That recipe no longer exists.',
  }),
  RECIPE_INVALID: define({
    code: 'RECIPE_INVALID',
    message: 'Recipe input failed validation: {issues}',
    status: 400,
    userMessage: 'The recipe could not be saved. Check that it has a title and a category.',
  }),
  RECIPE_ID_INVALID: define({
    code: 'RECIPE_ID_INVALID',
    message: 'Recipe id failed validation: {issues}',
    status: 400,
    userMessage: 'That recipe could not be found. Go back to the list and try again.',
  }),
  RECIPE_IMAGE_INVALID: define({
    code: 'RECIPE_IMAGE_INVALID',
    message: 'The picture token does not name an available picture',
    status: 400,
    userMessage: 'That picture is no longer available. Choose it again.',
  }),
  IMAGE_STORAGE_FAILURE: define({
    code: 'IMAGE_STORAGE_FAILURE',
    message: 'Picture storage operation failed',
    status: 500,
    userMessage: 'The picture could not be saved. Check that the disk has free space.',
  }),
  CATEGORY_NOT_FOUND: define({
    code: 'CATEGORY_NOT_FOUND',
    message: 'Category {id} was not found',
    status: 404,
    userMessage: 'That category does not exist. Pick one from the list.',
  }),
  RECIPE_LIST_INVALID: define({
    code: 'RECIPE_LIST_INVALID',
    message: 'Recipe list request failed validation: {issues}',
    status: 400,
    userMessage: 'The recipes could not be listed. Go back and try again.',
  }),
  RECIPE_MOVE_INVALID: define({
    code: 'RECIPE_MOVE_INVALID',
    message: 'Recipe move failed validation: {issues}',
    status: 400,
    userMessage: 'Those recipes could not be moved. Choose 1 to 500 recipes and a section.',
  }),
  CATEGORY_ID_INVALID: define({
    code: 'CATEGORY_ID_INVALID',
    message: 'Category id failed validation: {issues}',
    status: 400,
    userMessage: 'That section could not be found. Go back and try again.',
  }),
  CATEGORY_NAME_INVALID: define({
    code: 'CATEGORY_NAME_INVALID',
    message: 'Category name failed validation: {issues}',
    status: 400,
    userMessage: 'Section names must be 1 to 60 characters.',
  }),
  CATEGORY_NAME_TAKEN: define({
    code: 'CATEGORY_NAME_TAKEN',
    message: 'A category named {name} already exists',
    status: 409,
    userMessage: 'There is already a section called {name}.',
  }),
  CATEGORY_NOT_EMPTY: define({
    code: 'CATEGORY_NOT_EMPTY',
    message: 'Category {name} still has recipes',
    status: 409,
    userMessage: 'Move or delete the recipes in {name} first.',
  }),
  CATEGORY_LAST: define({
    code: 'CATEGORY_LAST',
    message: 'The last category cannot be deleted',
    status: 409,
    userMessage: 'A cookbook needs at least one section.',
  }),
  CATEGORY_ORDER_INVALID: define({
    code: 'CATEGORY_ORDER_INVALID',
    message: 'The category order must list every category exactly once',
    status: 400,
    userMessage: 'The sections changed since you opened the list. Reload and try again.',
  }),
  DATABASE_FAILURE: define({
    code: 'DATABASE_FAILURE',
    message: 'Database operation failed',
    status: 500,
    userMessage: 'Something went wrong with your saved recipes. Please try again.',
  }),
  DATABASE_SCHEMA_TOO_NEW: define({
    code: 'DATABASE_SCHEMA_TOO_NEW',
    message: 'Database schema version {found} is newer than the supported version {supported}',
    status: 500,
    userMessage: 'Your recipes were saved by a newer version of Cookbook. Please update the app to open them.',
  }),
  IMPORT_NO_RECIPE_FOUND: define({
    code: 'IMPORT_NO_RECIPE_FOUND',
    message: 'No recipe data was found',
    status: 422,
    userMessage: 'No recipe was found on that page. If you can see the recipe in your browser, use Send to Cookbook.',
  }),
  IMPORT_CLIPBOARD_INVALID: define({
    code: 'IMPORT_CLIPBOARD_INVALID',
    message: 'The clipboard payload was rejected: {reason}',
    status: 400,
    userMessage:
      'Nothing usable was copied. Copy the recipe text, or open a recipe in your browser and click the "Send to Cookbook" bookmark, then click Paste here.',
  }),
  IMPORT_PDF_UNREADABLE: define({
    code: 'IMPORT_PDF_UNREADABLE',
    message: 'The PDF could not be read: {reason}',
    status: 422,
    userMessage: 'That PDF could not be read: {reason}.',
  }),
  IMPORT_IMAGE_UNREADABLE: define({
    code: 'IMPORT_IMAGE_UNREADABLE',
    message: 'The photo could not be read: {reason}',
    status: 422,
    userMessage: 'That photo could not be read: {reason}.',
  }),
  IMPORT_OCR_NO_TEXT: define({
    code: 'IMPORT_OCR_NO_TEXT',
    message: 'No readable text was found in {thing}',
    status: 422,
    userMessage: "Cookbook couldn't read any text in {thing}. Try a sharper, well-lit photo taken straight on.",
  }),
  IMPORT_TEXT_NO_RECIPE: define({
    code: 'IMPORT_TEXT_NO_RECIPE',
    message: 'No ingredients or steps were found in the text',
    status: 422,
    userMessage: "Cookbook couldn't find ingredients or steps in that text.",
  }),
  HANDWRITING_READER_UNAVAILABLE: define({
    code: 'HANDWRITING_READER_UNAVAILABLE',
    message: 'The handwriting reader cannot run on this computer',
    status: 503,
    userMessage: "Handwriting reading isn't working on this computer.",
  }),
  HANDWRITING_READER_TOO_SLOW: define({
    code: 'HANDWRITING_READER_TOO_SLOW',
    message: 'The handwriting reader passed its deadline',
    status: 504,
    userMessage: 'Reading the handwriting took too long.',
  }),
  IMPORT_BUSY: define({
    code: 'IMPORT_BUSY',
    message: 'An import is already running',
    status: 409,
    userMessage: 'Cookbook is still busy. Try again in a few seconds.',
  }),
  COOKBOOK_FILE_INVALID: define({
    code: 'COOKBOOK_FILE_INVALID',
    message: 'The chosen file is not a readable cookbook export',
    status: 422,
    userMessage: "That file isn't a cookbook export.",
  }),
  COOKBOOK_EXPORT_TARGET_INVALID: define({
    code: 'COOKBOOK_EXPORT_TARGET_INVALID',
    message: 'The export target is inside the application data folder',
    status: 400,
    userMessage: "Cookbook can't save the export inside its own data folder. Choose another place, such as your Documents or a USB drive.",
  }),
  INTERNAL_ERROR: define({
    code: 'INTERNAL_ERROR',
    message: 'Unexpected internal error',
    status: 500,
    userMessage: 'Something went wrong. Please try again.',
  }),
} as const
