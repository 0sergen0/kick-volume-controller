(() => {
  const removedExports = new Set([
    "ChatroomProvider",
    "ChatRealtimeInjector",
    "ChatroomEntries",
    "HomeChatroomEntries",
    "ChatroomReplayEntries",
    "ChatroomWidthResizeElement",
  ]);
  const layoutExports = new Set(["Root", "Column", "ExpandButton", "CollapseButton", "Aside"]);
  const emptyComponent = () => null;
  const wrappedFactories = new WeakMap();
  const wrappedRegistries = new WeakSet();

  function wrapFactory(factory) {
    if (wrappedFactories.has(factory)) return wrappedFactories.get(factory);

    const source = Function.prototype.toString.call(factory);
    const isChatLayout = source.includes('"channel-chatroom"') &&
      source.includes('"ExpandButton"');
    if (!isChatLayout && ![...removedExports].some((name) => source.includes('"' + name + '"'))) {
      return factory;
    }

    function withoutChat(context) {
      const originalExports = context.s;
      let react;
      let getChatContext;
      function providerWithoutChat({ children, value = {} }) {
        if (!react || !getChatContext) return children;
        return react.createElement(getChatContext().Provider, {
          value: {
            channelId: 0,
            chatroomId: 0,
            channelSlug: "",
            subscriberBadges: [],
            ...value,
            isChatRulesAccepted: true,
            setIsChatRulesAccepted() {},
          },
        }, children);
      }
      // Turbopack registers value exports as [name, 0, value] and live exports
      // as [name, getter, optionalSetter]. Keep unrelated exports in the module.
      const filteredContext = new Proxy(context, {
        get(target, property) {
          if (property === "i") {
            return (...args) => {
              const imported = Reflect.apply(target.i, target, args);
              if (typeof imported.createElement === "function" &&
                  typeof imported.createContext === "function") react = imported;
              return imported;
            };
          }
          if (property !== "s") return Reflect.get(target, property);
          return (exports, ...args) => {
            const filtered = [];
            for (let index = 0; index < exports.length;) {
              const name = exports[index++];
              const tag = exports[index++];
              const remove = removedExports.has(name) || (isChatLayout && layoutExports.has(name));
              const replacement = name === "ChatroomProvider" ? providerWithoutChat : emptyComponent;
              if (tag === 0) {
                const value = exports[index++];
                if (name === "ChatroomContext") getChatContext = () => value;
                filtered.push(name, 0, remove ? replacement : value);
              } else {
                if (name === "ChatroomContext") getChatContext = tag;
                filtered.push(name, remove ? () => replacement : tag);
                if (typeof exports[index] === "function") filtered.push(exports[index++]);
              }
            }
            return Reflect.apply(originalExports, target, [filtered, ...args]);
          };
        },
      });
      return factory(filteredContext);
    }
    wrappedFactories.set(factory, withoutChat);
    return withoutChat;
  }

  function filterChunk(chunk, start = 1) {
    if (!Array.isArray(chunk)) return chunk;
    for (let index = start; index < chunk.length; index++) {
      if (Array.isArray(chunk[index])) filterChunk(chunk[index], 0);
      else if (typeof chunk[index] === "function") chunk[index] = wrapFactory(chunk[index]);
    }
    return chunk;
  }

  function watchRegistry(registry) {
    if (!registry || wrappedRegistries.has(registry)) return registry;
    wrappedRegistries.add(registry);
    if (Array.isArray(registry)) registry.forEach((chunk) => filterChunk(chunk));
    const push = registry.push;
    registry.push = function (...chunks) {
      return Reflect.apply(push, this, chunks.map((chunk) => filterChunk(chunk)));
    };
    return registry;
  }

  // Kick replaces the initial chunk array with the live runtime registry.
  // Intercept both so chat components never mount, including SPA navigation.
  let registry = watchRegistry(globalThis.TURBOPACK);
  Object.defineProperty(globalThis, "TURBOPACK", {
    configurable: true,
    get: () => registry,
    set: (value) => { registry = watchRegistry(value); },
  });
})();
