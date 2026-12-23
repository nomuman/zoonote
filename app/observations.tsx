import { useRef, useState, type FormEvent } from "react";
import { initialAnimals } from "../lib/animals";
import {
  addAnimal,
  matchingAnimal,
  renameAnimal,
  toggleMark,
  type Animal,
  type Journal,
  type Sighting,
} from "../lib/notebook";
import { focusAfterRender } from "./focus";
import { Icon, Portrait } from "./icons";

const filters = [
  { key: "all", label: "すべて" },
  { key: "seen", label: "見た" },
  { key: "favorite", label: "お気に入り" },
  { key: "nextVisit", label: "次回見たい" },
] as const;

type Filter = (typeof filters)[number]["key"];

type Props = {
  journal: Journal;
  animals: Animal[];
  sightings: Sighting[];
  date: string;
  today: string;
  disabled: boolean;
  selectedName?: string;
  save: (journal: Journal, message: string) => void;
  note: (animal: Animal) => void;
};

export function Observations({
  journal,
  animals,
  sightings,
  date,
  today,
  disabled,
  selectedName,
  save,
  note,
}: Props) {
  const emptyReset = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showFilters, setShowFilters] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [editing, setEditing] = useState<Animal | null>(null);
  const [problem, setProblem] = useState("");
  const seen = new Map(sightings.map((row) => [row.id, row.time]));
  const candidates = animals.filter(
    (animal) =>
      (!category || (animal.category ?? "追加した動物") === category) && matchingAnimal(animal, query),
  );
  const favorites = new Set(journal.favorite);
  const plans = new Set(journal.nextVisit);
  const lists = {
    all: candidates,
    seen: candidates.filter((animal) => seen.has(animal.id)),
    favorite: candidates.filter((animal) => favorites.has(animal.id)),
    nextVisit: candidates.filter((animal) => plans.has(animal.id)),
  };
  const visible = lists[filter];
  const options = filters.filter(({ key }) => key === "all" || key === filter || lists[key].length > 0);
  const active = [category, filter !== "all" && filters.find((f) => f.key === filter)?.label]
    .filter(Boolean)
    .join("・");

  function clearFilters() {
    setExpanded(null);
    setCategory("");
    setFilter("all");
    document.getElementById("animal-search")?.focus();
  }
  function resetFilters() {
    setQuery("");
    clearFilters();
  }
  function update(id: number, key: Exclude<Filter, "all">) {
    const time =
      date === today ? new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }) : "";
    save(toggleMark(journal, date, id, key, time), "");
    if (filter === key) {
      const index = visible.findIndex((row) => row.id === id);
      const next = visible[index + 1] ?? visible[index - 1];
      setExpanded(null);
      const prefix = key === "seen" ? "seen-" : "more-";
      focusAfterRender(() => (next ? document.getElementById(prefix + next.id) : emptyReset.current));
    }
  }
  function openEditor(animal: Animal) {
    setProblem("");
    setEditing(animal);
    focusAfterRender(() => document.getElementById("species-name"));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const { id, name, area } = editing;
    const next = id
      ? renameAnimal(journal, initialAnimals, id, name, area)
      : addAnimal(journal, initialAnimals, name, area);
    if (next === journal) {
      setProblem(
        name.trim()
          ? "同じ名前の動物がいます。名前とエリアは各50文字以内で入力してください。"
          : "動物の名前を入力してください。",
      );
      return;
    }
    save(next, id ? "動物の情報を変更しました" : "動物を追加しました");
    setEditing(null);
    resetFilters();
    const target = id || next.species.at(-1)?.id;
    focusAfterRender(() => document.getElementById("seen-" + target));
  }
  return (
    <section id="animals" aria-labelledby="animals-title" className="observations">
      <h2 className="visually-hidden" id="animals-title">
        動物の記録
      </h2>
      {editing && (
        <form onSubmit={submit} className="editor">
          <h3>{editing.id ? "動物の情報を編集" : "動物を追加"}</h3>
          <div className="field-pair">
            <label>
              名前
              <input
                id="species-name"
                maxLength={50}
                required
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </label>
            <label>
              エリア（任意）
              <input
                id="species-place"
                maxLength={50}
                value={editing.area}
                onChange={(e) => setEditing({ ...editing, area: e.target.value })}
              />
            </label>
          </div>
          {problem && (
            <p className="warning" role="alert">
              {problem}
            </p>
          )}
          <div className="inline-actions">
            <button className="primary" type="submit">
              {editing.id ? "動物の情報を保存" : "追加する"}
            </button>
            <button
              className="plain"
              type="button"
              onClick={() => {
                const origin = editing.id ? "more-" + editing.id : "add-animal";
                setEditing(null);
                focusAfterRender(() => document.getElementById(origin) ?? document.getElementById("animal-search"));
              }}
            >
              キャンセル
            </button>
          </div>
        </form>
      )}
      <div className="find-animals">
        <label className="search">
          <Icon name="search" size={18} />
          <input
            id="animal-search"
            type="search"
            aria-label="動物名やエリアで検索"
            placeholder="動物名・エリア"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setExpanded(null);
            }}
          />
        </label>
        <button
          type="button"
          className="filter-toggle"
          aria-controls="filter-panel"
          aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}
        >
          <Icon name="tune" size={18} />
          絞り込み
        </button>
      </div>
      <div hidden={!showFilters} id="filter-panel">
        <select
          aria-label="エリアで絞り込む"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setExpanded(null);
          }}
        >
          <option value="">全エリア</option>
          {["森", "アフリカ", "水辺", ...(journal.species.length ? ["追加した動物"] : [])].map((group) => (
            <option key={group}>{group}</option>
          ))}
        </select>
        {options.length > 1 && (
          <div className="filters" role="group" aria-label="動物を絞り込む">
            {options.map((item) => (
              <button
                aria-pressed={filter === item.key}
                key={item.key}
                onClick={() => {
                  setFilter(item.key);
                  setExpanded(null);
                }}
              >
                {item.label} <span>{lists[item.key].length}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {active && (
        <div className="filter-summary">
          <span role="status">
            {active} · {visible.length}件
          </span>
          <button className="plain" onClick={clearFilters}>
            絞り込みを解除
          </button>
        </div>
      )}
      <div className="animal-list">
        {visible.map((animal) => {
          const { id, name } = animal;
          const checked = seen.has(id);
          const favorite = favorites.has(id);
          const plan = plans.has(id);
          return (
            <article
              className={selectedName === name ? "animal-row selected" : "animal-row"}
              aria-current={selectedName === name ? "true" : undefined}
              key={id}
              onKeyDown={(event) => {
                if (event.key === "Escape" && expanded === id) {
                  setExpanded(null);
                  document.getElementById("more-" + id)?.focus();
                }
              }}
            >
              <div className="field-portrait">
                <Portrait id={id} />
                {(favorite || plan) && (
                  <span className="field-marks">
                    {favorite && (
                      <span className="favorite-mark" role="img" aria-label="お気に入り">
                        <Icon name="heart" size={13} solid />
                      </span>
                    )}
                    {plan && (
                      <span role="img" aria-label="次回見たい">
                        <Icon name="bookmark" size={13} solid />
                      </span>
                    )}
                  </span>
                )}
              </div>
              <div className="animal-copy">
                <h3>{name}</h3>
                {animal.area && <p className="muted">{animal.area}</p>}
              </div>
              <button
                type="button"
                id={"note-" + id}
                className="row-note"
                aria-label={name + "のメモを書く"}
                onClick={() => note(animal)}
                disabled={disabled}
              >
                メモ
              </button>
              <button
                type="button"
                id={"seen-" + id}
                className="seen"
                aria-label={name + "を見た"}
                aria-pressed={checked}
                disabled={disabled}
                onClick={() => update(id, "seen")}
              >
                <Icon name={checked ? "check" : "eye"} />
                {checked && seen.get(id) ? seen.get(id) : "見た"}
              </button>
              <button
                type="button"
                id={"more-" + id}
                title="お気に入り・次回見たい・その他"
                aria-label={name + "のその他の操作"}
                aria-controls={"marks-" + id}
                aria-expanded={expanded === id}
                className="show-marks"
                onClick={() => setExpanded(expanded === id ? null : id)}
              >
                <Icon name="more" size={20} />
              </button>
              <div
                className="animal-actions"
                hidden={expanded !== id}
                id={"marks-" + id}
              >
                <button
                  id={"favorite-" + id}
                  title="お気に入り"
                  aria-label={name + "をお気に入り"}
                  aria-pressed={favorite}
                  onClick={() => update(id, "favorite")}
                  disabled={disabled}
                >
                  <Icon name="heart" size={19} solid={favorite} />
                  お気に入り
                </button>
                <button
                  id={"nextVisit-" + id}
                  className="next-visit"
                  title="次回見たい"
                  aria-label={name + "を次回見たい"}
                  aria-pressed={plan}
                  onClick={() => update(id, "nextVisit")}
                  disabled={disabled}
                >
                  <Icon name="bookmark" size={17} solid={plan} />
                  次回見たい
                </button>
                {id > 6 && (
                  <button aria-label={name + "の情報を編集"} onClick={() => openEditor(animal)}>
                    編集
                  </button>
                )}
              </div>
            </article>
          );
        })}
        {visible.length === 0 && (
          <div className="empty">
            <p role="status">
              {candidates.length ? "この印をつけた動物はいません。" : "一致する動物がいません。"}
            </p>
            <button ref={emptyReset} className="secondary" onClick={resetFilters}>
              すべての動物を見る
            </button>
          </div>
        )}
      </div>
      <div className="add-animal">
        <button
          id="add-animal"
          className="plain"
          disabled={disabled}
          onClick={() => openEditor({ id: 0, name: query.trim(), area: "" })}
        >
          <Icon name="plus" size={17} />
          動物を追加
        </button>
      </div>
    </section>
  );
}
