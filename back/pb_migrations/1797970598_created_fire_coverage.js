/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = new Collection({
    "createRule": null,
    "deleteRule": null,
    "fields": [
      {
        "autogeneratePattern": "[a-z0-9]{15}",
        "help": "",
        "hidden": false,
        "id": "text3208210256",
        "max": 15,
        "min": 15,
        "name": "id",
        "pattern": "^[a-z0-9]+$",
        "presentable": false,
        "primaryKey": true,
        "required": true,
        "system": true,
        "type": "text"
      },
      {
        "help": "",
        "hidden": false,
        "id": "date255827474",
        "max": "",
        "min": "",
        "name": "since",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "date"
      },
      {
        "help": "",
        "hidden": false,
        "id": "date2401904003",
        "max": "",
        "min": "",
        "name": "until",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "date"
      },
      {
        "help": "",
        "hidden": false,
        "id": "select591414443",
        "maxSelect": 1,
        "name": "feed",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "archive",
          "live"
        ]
      }
    ],
    "id": "pbc_4055019082",
    "indexes": [
      "CREATE UNIQUE INDEX idx_fire_coverage ON fire_coverage (feed,since)"
    ],
    "listRule": null,
    "name": "fire_coverage",
    "system": false,
    "type": "base",
    "updateRule": null,
    "viewRule": null
  });

  return app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_4055019082");

  return app.delete(collection);
})
