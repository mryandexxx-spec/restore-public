import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONTENT, getDefinition } from '../test-build/content.js';
import { unifiedContent } from '../test-build/factory-content.js';
import { grayboxContent } from '../test-build/graybox-content.js';
import { WORLD_MAP } from '../test-build/graybox-layout.js';
import { applyAction, getUpgradeQuote, initialSave, Q2_LEDGER, toProgressView } from '../test-build/progression.js';
import { command, createState, getAbility, getSkillRange, getWeapon, ownedDamageScale } from '../test-build/core.js';
import { itemProfile, skillCard, squadChange, upgradeDetails } from '../test-build/party.js';

const content = grayboxContent(unifiedContent(DEFAULT_CONTENT));
const capacity = content.combat.defaultSquadSize;

test('one squad action replaces a chosen member and keeps every owned instance', () => {
  const save = initialSave(content), prior = structuredClone(save);
  const action = squadChange(save, capacity, 1, 'member', 'ivan');
  assert.deepEqual(action, {type:'squad', squadIds:['vanguard','ivan','warden'], activeHeroId:'vanguard'});
  assert.deepEqual(action, squadChange(save, capacity, 1, 'assign', 'ivan'));
  const next = applyAction(save, action, content).save;
  assert.deepEqual(next.checkpoint.squadIds, action.squadIds);
  assert.deepEqual(next.items, save.items);
  assert.deepEqual(next.equipment, save.equipment);
  assert.deepEqual(next.heroes, save.heroes);
  assert.deepEqual(save, prior);
  const lead = squadChange(next, capacity, 0, 'member', 'yaga');
  assert.equal(applyAction(next, lead, content).save.checkpoint.activeHeroId, 'yaga');
});

test('reject invalid slots, duplicates, last removal and unowned or unequipped reserves', () => {
  const save = initialSave(content);
  for (const [slot, id] of [[capacity,'ivan'], [-1,'ivan'], [1,'vanguard'], [2,'dobrynya']])
    assert.equal(squadChange(save, capacity, slot, 'assign', id), null);
  const reduced = applyAction(save,squadChange(save,capacity,0,'remove','ranger'),content).save;
  assert.deepEqual(squadChange(reduced,capacity,0,'member','ivan').squadIds,['vanguard','warden','ivan']);
  const solo = applyAction(reduced,squadChange(reduced,capacity,0,'remove','warden'),content).save;
  assert.equal(squadChange(solo,capacity,0,'member','vanguard'),null);
  delete save.equipment.ivan;
  assert.equal(squadChange(save,capacity,1,'member','ivan'),null);
});

test('Ivan card, owner-specific item, range and actual active ability agree in both regions', () => {
  const save = initialSave(content), hero = getDefinition(content.heroes,'ivan');
  const {owner, weapon} = itemProfile(content,save,save.equipment.ivan);
  assert.equal(owner.id,'ivan');
  assert.equal(weapon.name,'Охотничий лук');
  const party = applyAction(save,squadChange(save,capacity,0,'member','ivan'),content).save;
  for (const tactical of [false,true]) {
    const progress = toProgressView(party);
    const encounter = getDefinition(content.encounters,tactical?'q11-s1':'crossing');
    progress.regionId = encounter.regionId;
    progress.point = tactical ? {...WORLD_MAP.places.find(p=>p.id==='outskirts')} : {x:400,y:380};
    const state = createState(content,progress);
    assert.ok(command(state,{type:'scout',id:encounter.id}));
    assert.ok(command(state,{type:'enter'}));
    assert.deepEqual(getWeapon(state),weapon);
    const card = skillCard(hero,weapon,'ability2',tactical,ownedDamageScale(content,party,hero.id));
    assert.equal(card.name,getAbility(state,'ability2').name);
    assert.equal(card.name,tactical?'Прицельный выстрел':'Ровное дыхание');
    assert.ok(card.details.includes(String(getSkillRange(state,'ability2'))));
    assert.equal(card.details.includes('здоровья'),!tactical);
    assert.match(card.details,tactical?/базовый урон 38/:/базовый урон 11/);
  }
  party.items[party.equipment.ivan].level=4;
  const upgraded = skillCard(hero,getDefinition(content.weapons,'composite-bow'),'ability2',true,ownedDamageScale(content,party,hero.id));
  assert.match(upgraded.details,/460/);
  assert.match(upgraded.details,/базовый урон 51/);
});

test('upgrade quotes show the current bonus, next bonus and remaining stock without a max-level promise', () => {
  const save = initialSave(content), id = save.equipment.ivan, max = Q2_LEDGER.upgrade.maximumLevel;
  const details = () => upgradeDetails(save.items[id].level,getUpgradeQuote(save,id,Q2_LEDGER),save.balances.supplies,max);
  save.items[id].level = 4;
  assert.match(details(),/\+36% → \+48% · Не хватает 12 прип/);
  save.balances.supplies = 13;
  assert.match(details(),/Останется 1 прип/);
  save.items[id].level = max;
  assert.match(details(),/\+48%$/);
  assert.doesNotMatch(details(),/→/);
});
